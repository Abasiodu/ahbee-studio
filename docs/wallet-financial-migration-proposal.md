# Ahbee AI wallet financial migration proposal

**Status: review only — not applied.** This is an additive proposal based on the schema inspected on 2026-12-26. It intentionally does not alter unrelated policies, subscription records, payment rows, or existing wallet balances. The existing checkpoint is `1edcced4d045e04548a68101fbd166c225b3f035`.

## Existing-schema facts and assumptions

- `wallets` has one nonnegative `balance_kobo` and authenticated owners can select their own wallet.
- `wallet_transactions` has a unique `reference`, positive `amount_kobo`, kinds `funding`/`subscription`, and statuses `pending`/`success`/`failed`.
- `billing_history` stores verified Paystack charges under provider `paystack`, currency `NGN`, status `success`, and `amount_cents = round(Paystack amount kobo / 100)` in the current writer. Despite the column name, the existing Paystack value is whole naira; 10% commission kobo is therefore `amount_cents * 10` at the default 10% rate.
- `referral_attributions` has one attribution per referred user and an existing self-referral check.
- Verified admin status currently means the user is in `admin_users`, has confirmed email, and matches the existing `info@ahbeeagency.com` rule. Admin HTTP routes must call the existing verified-admin check before invoking service-only routines.
- Subscription charges must remain available without a wallet PIN. PIN checks apply only to wallet routes and wallet-sensitive actions.

## Migration SQL (review draft)

Run only after explicit approval. This SQL adds new schema and routines; it does not create or update historical referral rewards. A separate reviewed reconciliation run is required if historical commissions should be backfilled.

```sql
BEGIN;

ALTER TABLE public.wallets
  ADD COLUMN withdrawable_balance_kobo bigint NOT NULL DEFAULT 0
  CONSTRAINT wallets_withdrawable_balance_nonnegative
  CHECK (withdrawable_balance_kobo >= 0);

-- Existing wallet UI/readers can still read the purchased balance, but the
-- new withdrawable amount is returned by authenticated server endpoints only.
REVOKE SELECT ON TABLE public.wallets FROM authenticated;
GRANT SELECT (user_id, balance_kobo, currency, updated_at)
  ON TABLE public.wallets TO authenticated;

ALTER TABLE public.wallet_transactions
  DROP CONSTRAINT wallet_transactions_kind_check,
  ADD CONSTRAINT wallet_transactions_kind_check
    CHECK (kind IN ('funding','subscription','referral_transfer','withdrawal'));
ALTER TABLE public.wallet_transactions
  DROP CONSTRAINT wallet_transactions_status_check,
  ADD CONSTRAINT wallet_transactions_status_check
    CHECK (status IN ('pending','success','failed','rejected','reversed'));

CREATE TABLE public.wallet_pin_credentials (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  salt bytea NOT NULL CHECK (octet_length(salt) = 16),
  pin_hash bytea NOT NULL CHECK (octet_length(pin_hash) = 32),
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.wallet_unlock_sessions (
  token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wallet_unlock_sessions_user_expiry
  ON public.wallet_unlock_sessions(user_id, expires_at);

CREATE TABLE public.wallet_referral_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  commission_basis_points integer NOT NULL DEFAULT 1000
    CHECK (commission_basis_points BETWEEN 0 AND 10000),
  recurring_commissions_enabled boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.wallet_referral_settings(singleton) VALUES (true);

CREATE TABLE public.wallet_withdrawal_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  withdrawals_enabled boolean NOT NULL DEFAULT false,
  minimum_amount_kobo bigint NOT NULL DEFAULT 100000
    CHECK (minimum_amount_kobo >= 0),
  fixed_fee_kobo bigint NOT NULL DEFAULT 0 CHECK (fixed_fee_kobo >= 0),
  fee_basis_points integer NOT NULL DEFAULT 0
    CHECK (fee_basis_points BETWEEN 0 AND 10000),
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.wallet_withdrawal_settings(singleton) VALUES (true);

CREATE TABLE public.referral_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_reference text NOT NULL UNIQUE,
  referrer_user_id uuid NOT NULL REFERENCES auth.users(id),
  referred_user_id uuid NOT NULL REFERENCES auth.users(id),
  commission_basis_points integer NOT NULL CHECK (commission_basis_points BETWEEN 0 AND 10000),
  recurring_charge boolean NOT NULL,
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  available_kobo bigint NOT NULL DEFAULT 0 CHECK (available_kobo >= 0),
  transferred_kobo bigint NOT NULL DEFAULT 0 CHECK (transferred_kobo >= 0),
  reversed_kobo bigint NOT NULL DEFAULT 0 CHECK (reversed_kobo >= 0),
  debt_recovery_kobo bigint NOT NULL DEFAULT 0 CHECK (debt_recovery_kobo >= 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','reversed')),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (referrer_user_id <> referred_user_id),
  CHECK (transferred_kobo <= amount_kobo),
  CHECK (available_kobo + reversed_kobo + debt_recovery_kobo <= amount_kobo)
);
CREATE INDEX referral_rewards_owner_created
  ON public.referral_rewards(referrer_user_id, created_at DESC);

CREATE TABLE public.wallet_bank_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  paystack_recipient_code text NOT NULL UNIQUE,
  bank_code text NOT NULL,
  bank_name text NOT NULL,
  account_name text NOT NULL,
  account_last4 text NOT NULL CHECK (account_last4 ~ '^[0-9]{4}$'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wallet_bank_recipients_owner
  ON public.wallet_bank_recipients(user_id, created_at DESC);

CREATE TABLE public.wallet_withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  recipient_id uuid NOT NULL REFERENCES public.wallet_bank_recipients(id),
  idempotency_key uuid NOT NULL,
  reference text NOT NULL UNIQUE,
  requested_kobo bigint NOT NULL CHECK (requested_kobo > 0),
  fee_kobo bigint NOT NULL CHECK (fee_kobo >= 0),
  net_kobo bigint NOT NULL CHECK (net_kobo > 0),
  bank_name text NOT NULL,
  account_name text NOT NULL,
  account_last4 text NOT NULL CHECK (account_last4 ~ '^[0-9]{4}$'),
  paystack_recipient_code text NOT NULL,
  paystack_transfer_code text,
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','approved','processing','pending','success','rejected','failed','reversed')),
  funds_restored boolean NOT NULL DEFAULT false,
  last_paystack_event_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, idempotency_key)
);
CREATE INDEX wallet_withdrawals_owner_created
  ON public.wallet_withdrawals(user_id, created_at DESC);
CREATE INDEX wallet_withdrawals_status_created
  ON public.wallet_withdrawals(status, created_at DESC);

CREATE TABLE public.wallet_transfer_webhook_events (
  event_key text PRIMARY KEY,
  reference text NOT NULL,
  event_type text NOT NULL,
  occurred_at timestamptz NOT NULL,
  disposition text NOT NULL CHECK (disposition IN ('applied','stale')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.referral_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_reference text NOT NULL REFERENCES public.referral_rewards(payment_reference),
  provider_event_key text NOT NULL UNIQUE,
  reversal_reference text NOT NULL UNIQUE,
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.referral_reconciliation_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_reference text NOT NULL REFERENCES public.referral_rewards(payment_reference),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  reversal_reference text NOT NULL,
  original_liability_kobo bigint NOT NULL CHECK (original_liability_kobo > 0),
  outstanding_kobo bigint NOT NULL CHECK (outstanding_kobo >= 0),
  recovered_kobo bigint NOT NULL DEFAULT 0 CHECK (recovered_kobo >= 0),
  written_off_kobo bigint NOT NULL DEFAULT 0 CHECK (written_off_kobo >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','settled','written_off')),
  resolution_note text,
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (outstanding_kobo + recovered_kobo + written_off_kobo <= original_liability_kobo)
);
CREATE INDEX referral_reconciliation_owner_open
  ON public.referral_reconciliation_cases(user_id, created_at)
  WHERE status = 'open';

CREATE TABLE public.wallet_financial_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text UNIQUE,
  actor_user_id uuid REFERENCES auth.users(id),
  subject_user_id uuid REFERENCES auth.users(id),
  event_type text NOT NULL,
  reference text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wallet_financial_audit_subject_created
  ON public.wallet_financial_audit(subject_user_id, created_at DESC);

-- New tables are server-only. RLS is still enabled. No client-side balance,
-- PIN, bank-recipient, referral-ledger, or withdrawal writes are allowed.
DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'wallet_pin_credentials','wallet_unlock_sessions','wallet_referral_settings',
    'wallet_withdrawal_settings','referral_rewards','wallet_bank_recipients',
    'wallet_withdrawals','wallet_transfer_webhook_events','referral_reversals',
    'referral_reconciliation_cases','wallet_financial_audit'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END
$rls$;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.wallet_pin_credentials,public.wallet_unlock_sessions TO service_role;
GRANT SELECT,UPDATE ON public.wallet_referral_settings,public.wallet_withdrawal_settings TO service_role;
GRANT SELECT,INSERT,UPDATE ON public.referral_rewards,public.wallet_bank_recipients,public.wallet_withdrawals,
  public.referral_reconciliation_cases TO service_role;
GRANT SELECT,INSERT ON public.wallet_transfer_webhook_events,public.referral_reversals,
  public.wallet_financial_audit TO service_role;

-- Definer routines are callable only from server routes using service_role.
-- PIN hashing uses Node scrypt (N=32768, r=8, p=1, 32-byte output) with a
-- random 16-byte salt. Raw PINs and raw unlock tokens never enter SQL.
CREATE OR REPLACE FUNCTION public.wallet_set_pin(
  p_user_id uuid, p_salt bytea, p_pin_hash bytea,
  p_expected_hash bytea DEFAULT NULL, p_verified_reset boolean DEFAULT false
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.wallet_pin_credentials%ROWTYPE;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF octet_length(p_salt) <> 16 OR octet_length(p_pin_hash) <> 32 THEN RAISE EXCEPTION 'invalid PIN verifier'; END IF;
  SELECT * INTO c FROM public.wallet_pin_credentials WHERE user_id=p_user_id FOR UPDATE;
  IF FOUND THEN
    IF p_expected_hash IS NOT NULL AND c.pin_hash <> p_expected_hash THEN RETURN false; END IF;
    IF p_expected_hash IS NULL AND NOT p_verified_reset THEN RAISE EXCEPTION 'verified reset required'; END IF;
    UPDATE public.wallet_pin_credentials SET salt=p_salt,pin_hash=p_pin_hash,
      failed_attempts=0,locked_until=NULL,updated_at=now() WHERE user_id=p_user_id;
  ELSE
    INSERT INTO public.wallet_pin_credentials(user_id,salt,pin_hash)
      VALUES(p_user_id,p_salt,p_pin_hash);
  END IF;
  DELETE FROM public.wallet_unlock_sessions WHERE user_id=p_user_id;
  INSERT INTO public.wallet_financial_audit(subject_user_id,event_type)
    VALUES(p_user_id,CASE WHEN c.user_id IS NULL THEN 'wallet_pin_created' ELSE 'wallet_pin_changed_or_reset' END);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_pin_failure(p_user_id uuid)
RETURNS TABLE(remaining_attempts integer, locked_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  UPDATE public.wallet_pin_credentials
    SET failed_attempts=failed_attempts+1,
        locked_until=CASE WHEN failed_attempts+1 >= 5 THEN now()+interval '15 minutes' ELSE locked_until END,
        updated_at=now()
    WHERE user_id=p_user_id AND (locked_until IS NULL OR locked_until <= now())
    RETURNING failed_attempts INTO n;
  IF NOT FOUND THEN RAISE EXCEPTION 'PIN unavailable or locked'; END IF;
  RETURN QUERY SELECT GREATEST(0,5-n), (SELECT c.locked_until FROM public.wallet_pin_credentials c WHERE c.user_id=p_user_id);
END $$;

CREATE OR REPLACE FUNCTION public.wallet_pin_success(p_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  UPDATE public.wallet_pin_credentials SET failed_attempts=0,locked_until=NULL,updated_at=now()
    WHERE user_id=p_user_id AND (locked_until IS NULL OR locked_until<=now());
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_unlock_session_create(
  p_user_id uuid,p_token_hash bytea,p_expires_at timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF octet_length(p_token_hash)<>32 OR p_expires_at<=now() OR p_expires_at>now()+interval '10 minutes' THEN
    RAISE EXCEPTION 'invalid unlock session';
  END IF;
  DELETE FROM public.wallet_unlock_sessions WHERE user_id=p_user_id AND expires_at<=now();
  INSERT INTO public.wallet_unlock_sessions(token_hash,user_id,expires_at)
    VALUES(p_token_hash,p_user_id,p_expires_at);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_unlock_session_check(p_user_id uuid,p_token_hash bytea)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  RETURN EXISTS(SELECT 1 FROM public.wallet_unlock_sessions
    WHERE user_id=p_user_id AND token_hash=p_token_hash AND expires_at>now());
END $$;

CREATE OR REPLACE FUNCTION public.wallet_unlock_session_revoke(p_user_id uuid,p_token_hash bytea DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF p_token_hash IS NULL THEN DELETE FROM public.wallet_unlock_sessions WHERE user_id=p_user_id;
  ELSE DELETE FROM public.wallet_unlock_sessions WHERE user_id=p_user_id AND token_hash=p_token_hash; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_is_verified_admin(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS(SELECT 1 FROM public.admin_users a JOIN auth.users u ON u.id=a.user_id
    WHERE a.user_id=p_user_id AND lower(u.email)='info@ahbeeagency.com'
      AND u.email_confirmed_at IS NOT NULL)
$$;

CREATE OR REPLACE FUNCTION public.wallet_update_settings(
  p_admin_id uuid,p_minimum_kobo bigint,p_fixed_fee_kobo bigint,
  p_fee_basis_points integer,p_withdrawals_enabled boolean,
  p_commission_basis_points integer,p_recurring_enabled boolean
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role()<>'service_role' OR NOT public.wallet_is_verified_admin(p_admin_id) THEN
    RAISE EXCEPTION 'verified administrator required' USING ERRCODE='42501';
  END IF;
  IF p_minimum_kobo<0 OR p_fixed_fee_kobo<0 OR p_fee_basis_points NOT BETWEEN 0 AND 10000
     OR p_commission_basis_points NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'invalid settings'; END IF;
  UPDATE public.wallet_withdrawal_settings SET minimum_amount_kobo=p_minimum_kobo,
    fixed_fee_kobo=p_fixed_fee_kobo,fee_basis_points=p_fee_basis_points,
    withdrawals_enabled=p_withdrawals_enabled,updated_by=p_admin_id,updated_at=now()
    WHERE singleton=true;
  UPDATE public.wallet_referral_settings SET commission_basis_points=p_commission_basis_points,
    recurring_commissions_enabled=p_recurring_enabled,updated_by=p_admin_id,updated_at=now()
    WHERE singleton=true;
  INSERT INTO public.wallet_financial_audit(actor_user_id,event_type,details)
    VALUES(p_admin_id,'wallet_settings_updated',jsonb_build_object(
      'minimum_kobo',p_minimum_kobo,'fixed_fee_kobo',p_fixed_fee_kobo,
      'fee_basis_points',p_fee_basis_points,'withdrawals_enabled',p_withdrawals_enabled,
      'commission_basis_points',p_commission_basis_points,'recurring_enabled',p_recurring_enabled));
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_record_referral_payment(p_reference text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE b public.billing_history%ROWTYPE; a public.referral_attributions%ROWTYPE;
  s public.wallet_referral_settings%ROWTYPE; recurring boolean; reward bigint;
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO b FROM public.billing_history WHERE provider='paystack'
    AND provider_invoice_id=p_reference AND status='success' AND currency='NGN' FOR SHARE;
  IF NOT FOUND OR b.amount_cents IS NULL OR b.amount_cents<=0 THEN RETURN false; END IF;
  SELECT * INTO a FROM public.referral_attributions WHERE referred_user_id=b.user_id FOR SHARE;
  IF NOT FOUND OR a.referrer_user_id=b.user_id THEN RETURN false; END IF;
  SELECT * INTO s FROM public.wallet_referral_settings WHERE singleton=true;
  SELECT EXISTS(SELECT 1 FROM public.billing_history prior WHERE prior.user_id=b.user_id
    AND prior.provider='paystack' AND prior.status='success' AND prior.currency='NGN'
    AND prior.provider_invoice_id<>b.provider_invoice_id
    AND COALESCE(prior.issued_at,prior.created_at)<COALESCE(b.issued_at,b.created_at)) INTO recurring;
  IF recurring AND NOT s.recurring_commissions_enabled THEN RETURN false; END IF;
  reward:=round(b.amount_cents::numeric*100*s.commission_basis_points/10000)::bigint;
  IF reward<=0 THEN RETURN false; END IF;
  INSERT INTO public.referral_rewards(payment_reference,referrer_user_id,referred_user_id,
    commission_basis_points,recurring_charge,amount_kobo)
    VALUES(p_reference,a.referrer_user_id,b.user_id,s.commission_basis_points,recurring,reward)
    ON CONFLICT(payment_reference) DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.wallet_financial_audit(subject_user_id,event_type,reference,details)
    VALUES(a.referrer_user_id,'referral_reward_pending',p_reference,
      jsonb_build_object('amount_kobo',reward,'referred_user_id',b.user_id,
                         'commission_basis_points',s.commission_basis_points,'recurring',recurring));
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_review_referral(p_admin uuid,p_reward uuid,p_decision text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.referral_rewards%ROWTYPE; c public.referral_reconciliation_cases%ROWTYPE;
  left_k bigint; take_k bigint;
BEGIN
  IF auth.role()<>'service_role' OR NOT public.wallet_is_verified_admin(p_admin) THEN
    RAISE EXCEPTION 'verified administrator required' USING ERRCODE='42501'; END IF;
  IF p_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'invalid decision'; END IF;
  SELECT * INTO r FROM public.referral_rewards WHERE id=p_reward FOR UPDATE;
  IF NOT FOUND OR r.status<>'pending' THEN RETURN false; END IF;
  IF p_decision='reject' THEN
    UPDATE public.referral_rewards SET status='rejected',reviewed_by=p_admin,reviewed_at=now() WHERE id=p_reward;
  ELSE
    left_k:=r.amount_kobo-r.reversed_kobo-r.debt_recovery_kobo;
    FOR c IN SELECT * FROM public.referral_reconciliation_cases
      WHERE user_id=r.referrer_user_id AND status='open' AND outstanding_kobo>0
      ORDER BY created_at,id FOR UPDATE LOOP
      EXIT WHEN left_k=0;
      take_k:=LEAST(left_k,c.outstanding_kobo);
      UPDATE public.referral_reconciliation_cases SET outstanding_kobo=outstanding_kobo-take_k,
        recovered_kobo=recovered_kobo+take_k,
        status=CASE WHEN outstanding_kobo-take_k=0 THEN 'settled' ELSE 'open' END
        WHERE id=c.id;
      left_k:=left_k-take_k;
      UPDATE public.referral_rewards SET debt_recovery_kobo=debt_recovery_kobo+take_k WHERE id=p_reward;
    END LOOP;
    UPDATE public.referral_rewards SET status='approved',available_kobo=left_k,
      reviewed_by=p_admin,reviewed_at=now() WHERE id=p_reward;
  END IF;
  INSERT INTO public.wallet_financial_audit(actor_user_id,subject_user_id,event_type,reference)
    VALUES(p_admin,r.referrer_user_id,'referral_'||p_decision,r.payment_reference);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_transfer_referral(
  p_user uuid,p_amount bigint,p_reference text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE w public.wallets%ROWTYPE; r record; left_k bigint:=p_amount; take_k bigint; available_k bigint;
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF p_amount<=0 OR p_reference IS NULL OR length(p_reference)>180 THEN RAISE EXCEPTION 'invalid transfer'; END IF;
  INSERT INTO public.wallets(user_id,balance_kobo,currency) VALUES(p_user,0,'NGN') ON CONFLICT(user_id) DO NOTHING;
  SELECT * INTO w FROM public.wallets WHERE user_id=p_user FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.wallet_transactions WHERE reference=p_reference) THEN
    RETURN EXISTS(SELECT 1 FROM public.wallet_transactions WHERE reference=p_reference
      AND user_id=p_user AND kind='referral_transfer' AND amount_kobo=p_amount);
  END IF;
  SELECT coalesce(sum(available_kobo),0) INTO available_k FROM public.referral_rewards
    WHERE referrer_user_id=p_user AND status='approved';
  IF available_k<p_amount THEN RAISE EXCEPTION 'insufficient available referral balance' USING ERRCODE='22003'; END IF;
  FOR r IN SELECT id,available_kobo FROM public.referral_rewards
    WHERE referrer_user_id=p_user AND status='approved' AND available_kobo>0
    ORDER BY created_at,id FOR UPDATE LOOP
    EXIT WHEN left_k=0; take_k:=LEAST(left_k,r.available_kobo);
    UPDATE public.referral_rewards SET available_kobo=available_kobo-take_k,
      transferred_kobo=transferred_kobo+take_k WHERE id=r.id;
    left_k:=left_k-take_k;
  END LOOP;
  UPDATE public.wallets SET withdrawable_balance_kobo=withdrawable_balance_kobo+p_amount,updated_at=now()
    WHERE user_id=p_user;
  INSERT INTO public.wallet_transactions(user_id,reference,kind,amount_kobo,status,description,processed_at)
    VALUES(p_user,p_reference,'referral_transfer',p_amount,'success','Approved referral earnings transferred',now());
  INSERT INTO public.wallet_financial_audit(subject_user_id,event_type,reference,details)
    VALUES(p_user,'referral_transfer',p_reference,jsonb_build_object('amount_kobo',p_amount));
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_request_withdrawal(
  p_user uuid,p_recipient uuid,p_amount bigint,p_idempotency uuid,p_reference text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE w public.wallets%ROWTYPE; b public.wallet_bank_recipients%ROWTYPE;
  s public.wallet_withdrawal_settings%ROWTYPE; old public.wallet_withdrawals%ROWTYPE;
  fee_k bigint; new_id uuid;
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF p_amount<=0 OR p_idempotency IS NULL OR p_reference IS NULL THEN RAISE EXCEPTION 'invalid withdrawal'; END IF;
  SELECT * INTO old FROM public.wallet_withdrawals WHERE user_id=p_user AND idempotency_key=p_idempotency;
  IF FOUND THEN
    IF old.requested_kobo<>p_amount THEN RAISE EXCEPTION 'idempotency key payload mismatch'; END IF;
    RETURN old.id;
  END IF;
  SELECT * INTO s FROM public.wallet_withdrawal_settings WHERE singleton=true FOR SHARE;
  IF NOT s.withdrawals_enabled THEN RAISE EXCEPTION 'withdrawals disabled'; END IF;
  IF p_amount<s.minimum_amount_kobo THEN RAISE EXCEPTION 'below minimum withdrawal'; END IF;
  SELECT * INTO b FROM public.wallet_bank_recipients WHERE id=p_recipient AND user_id=p_user AND active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'recipient unavailable'; END IF;
  fee_k:=s.fixed_fee_kobo+ceil(p_amount::numeric*s.fee_basis_points/10000)::bigint;
  IF fee_k>=p_amount THEN RAISE EXCEPTION 'fee exceeds withdrawal'; END IF;
  INSERT INTO public.wallets(user_id,balance_kobo,currency) VALUES(p_user,0,'NGN') ON CONFLICT(user_id) DO NOTHING;
  SELECT * INTO w FROM public.wallets WHERE user_id=p_user FOR UPDATE;
  -- Recheck after taking the per-user wallet lock to make parallel retries idempotent.
  SELECT * INTO old FROM public.wallet_withdrawals WHERE user_id=p_user AND idempotency_key=p_idempotency;
  IF FOUND THEN
    IF old.requested_kobo<>p_amount THEN RAISE EXCEPTION 'idempotency key payload mismatch'; END IF;
    RETURN old.id;
  END IF;
  IF w.withdrawable_balance_kobo<p_amount THEN RAISE EXCEPTION 'insufficient withdrawable balance' USING ERRCODE='22003'; END IF;
  UPDATE public.wallets SET withdrawable_balance_kobo=withdrawable_balance_kobo-p_amount,updated_at=now() WHERE user_id=p_user;
  INSERT INTO public.wallet_withdrawals(user_id,recipient_id,idempotency_key,reference,requested_kobo,
    fee_kobo,net_kobo,bank_name,account_name,account_last4,paystack_recipient_code)
    VALUES(p_user,p_recipient,p_idempotency,p_reference,p_amount,fee_k,p_amount-fee_k,
      b.bank_name,b.account_name,b.account_last4,b.paystack_recipient_code) RETURNING id INTO new_id;
  INSERT INTO public.wallet_transactions(user_id,reference,kind,amount_kobo,status,description)
    VALUES(p_user,p_reference,'withdrawal',p_amount,'pending','Withdrawal reserved pending admin approval');
  INSERT INTO public.wallet_financial_audit(subject_user_id,event_type,reference,details)
    VALUES(p_user,'withdrawal_requested',p_reference,
      jsonb_build_object('amount_kobo',p_amount,'fee_kobo',fee_k,'net_kobo',p_amount-fee_k));
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_review_withdrawal(
  p_admin uuid,p_withdrawal uuid,p_decision text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.wallet_withdrawals%ROWTYPE;
BEGIN
  IF auth.role()<>'service_role' OR NOT public.wallet_is_verified_admin(p_admin) THEN
    RAISE EXCEPTION 'verified administrator required' USING ERRCODE='42501'; END IF;
  IF p_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'invalid decision'; END IF;
  SELECT * INTO d FROM public.wallet_withdrawals WHERE id=p_withdrawal FOR UPDATE;
  IF NOT FOUND OR d.status<>'requested' THEN RETURN false; END IF;
  IF p_decision='reject' THEN
    UPDATE public.wallets SET withdrawable_balance_kobo=withdrawable_balance_kobo+d.requested_kobo,updated_at=now()
      WHERE user_id=d.user_id;
    UPDATE public.wallet_withdrawals SET status='rejected',funds_restored=true,
      reviewed_by=p_admin,reviewed_at=now(),updated_at=now() WHERE id=d.id;
    UPDATE public.wallet_transactions SET status='rejected',processed_at=now()
      WHERE reference=d.reference AND kind='withdrawal';
  ELSE
    UPDATE public.wallet_withdrawals SET status='approved',reviewed_by=p_admin,
      reviewed_at=now(),updated_at=now() WHERE id=d.id;
  END IF;
  INSERT INTO public.wallet_financial_audit(actor_user_id,subject_user_id,event_type,reference)
    VALUES(p_admin,d.user_id,'withdrawal_'||p_decision,d.reference);
  RETURN true;
END $$;

-- The server calls this only after approval and before the Paystack request.
-- Replaying the same approved reference is safe; a non-approved request cannot
-- enter the payout state machine.
CREATE OR REPLACE FUNCTION public.wallet_mark_transfer_started(
  p_admin uuid,p_reference text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.wallet_withdrawals%ROWTYPE;
BEGIN
  IF auth.role()<>'service_role' OR NOT public.wallet_is_verified_admin(p_admin) THEN
    RAISE EXCEPTION 'verified administrator required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO d FROM public.wallet_withdrawals WHERE reference=p_reference FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'withdrawal not found'; END IF;
  IF d.status='processing' THEN RETURN true; END IF;
  IF d.status<>'approved' THEN RETURN false; END IF;
  UPDATE public.wallet_withdrawals SET status='processing',updated_at=now() WHERE id=d.id;
  INSERT INTO public.wallet_financial_audit(actor_user_id,subject_user_id,event_type,reference)
    VALUES(p_admin,d.user_id,'withdrawal_transfer_started',p_reference);
  RETURN true;
END $$;

-- p_event_key must be derived from signed Paystack event type/reference/timestamp.
-- The withdrawal is locked and fields/transition validated before the event key
-- is inserted. An invalid event raises without consuming its identifier. A
-- well-formed stale event is recorded with disposition=stale and has no effect.
CREATE OR REPLACE FUNCTION public.wallet_apply_transfer_event(
  p_event_key text,p_reference text,p_status text,p_occurred_at timestamptz,
  p_transfer_code text DEFAULT NULL
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.wallet_withdrawals%ROWTYPE; next_status text; disposition text:='applied';
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF p_event_key IS NULL OR p_event_key='' OR length(p_event_key)>300 OR p_reference IS NULL
     OR p_occurred_at IS NULL OR p_occurred_at>now()+interval '5 minutes'
     OR p_status IS NULL OR p_status NOT IN ('pending','success','failed','reversed') THEN
    RAISE EXCEPTION 'malformed transfer event';
  END IF;
  SELECT * INTO d FROM public.wallet_withdrawals WHERE reference=p_reference FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown withdrawal reference'; END IF;
  IF EXISTS(SELECT 1 FROM public.wallet_transfer_webhook_events WHERE event_key=p_event_key) THEN
    RETURN 'duplicate';
  END IF;
  IF p_status='pending' AND d.status NOT IN ('processing','pending') THEN disposition:='stale'; END IF;
  IF p_status='success' AND d.status NOT IN ('processing','pending','success') THEN disposition:='stale'; END IF;
  IF p_status='failed' AND d.status NOT IN ('processing','pending') THEN disposition:='stale'; END IF;
  IF p_status='reversed' AND d.status<>'success' THEN disposition:='stale'; END IF;
  IF d.last_paystack_event_at IS NOT NULL AND p_occurred_at<d.last_paystack_event_at THEN disposition:='stale'; END IF;

  -- Consume the event key only after row lock and structural/state validation.
  INSERT INTO public.wallet_transfer_webhook_events(event_key,reference,event_type,occurred_at,disposition)
    VALUES(p_event_key,p_reference,p_status,p_occurred_at,disposition)
    ON CONFLICT(event_key) DO NOTHING;
  IF NOT FOUND THEN RETURN 'duplicate'; END IF;
  IF disposition='stale' THEN RETURN 'stale'; END IF;

  next_status:=p_status;
  IF p_status IN ('failed','reversed') AND NOT d.funds_restored THEN
    UPDATE public.wallets SET withdrawable_balance_kobo=withdrawable_balance_kobo+d.requested_kobo,updated_at=now()
      WHERE user_id=d.user_id;
    UPDATE public.wallet_withdrawals SET funds_restored=true WHERE id=d.id;
  END IF;
  UPDATE public.wallet_withdrawals SET status=next_status,
    paystack_transfer_code=COALESCE(p_transfer_code,paystack_transfer_code),
    last_paystack_event_at=GREATEST(COALESCE(last_paystack_event_at,p_occurred_at),p_occurred_at),updated_at=now()
    WHERE id=d.id;
  UPDATE public.wallet_transactions SET status=next_status,processed_at=now()
    WHERE reference=p_reference AND kind='withdrawal';
  INSERT INTO public.wallet_financial_audit(event_key,subject_user_id,event_type,reference,details)
    VALUES('paystack:'||p_event_key,d.user_id,'paystack_transfer_'||p_status,p_reference,
      jsonb_build_object('transfer_code',p_transfer_code,'occurred_at',p_occurred_at));
  RETURN 'applied';
END $$;

-- Refund/chargeback reversal preserves the original reward and records a case.
-- Available reward is removed first, then unwithdrawn referral funds. Anything
-- already paid out becomes an open liability; future approved referral rewards
-- offset that liability before becoming available (wallet_review_referral).
CREATE OR REPLACE FUNCTION public.wallet_reverse_referral(
  p_event_key text,p_payment_reference text,p_reversal_reference text,p_amount_kobo bigint
) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.referral_rewards%ROWTYPE; w public.wallets%ROWTYPE;
  v_referrer uuid; remaining_k bigint; available_take bigint; wallet_take bigint;
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF p_event_key IS NULL OR p_reversal_reference IS NULL OR p_amount_kobo<=0 THEN
    RAISE EXCEPTION 'malformed reversal'; END IF;
  -- Lock order matches transfer/withdrawal operations: wallet first, reward second.
  SELECT referrer_user_id INTO v_referrer FROM public.referral_rewards
    WHERE payment_reference=p_payment_reference;
  IF NOT FOUND THEN RAISE EXCEPTION 'reward not found'; END IF;
  INSERT INTO public.wallets(user_id,balance_kobo,currency) VALUES(v_referrer,0,'NGN') ON CONFLICT(user_id) DO NOTHING;
  SELECT * INTO w FROM public.wallets WHERE user_id=v_referrer FOR UPDATE;
  SELECT * INTO r FROM public.referral_rewards WHERE payment_reference=p_payment_reference FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.referral_reversals WHERE provider_event_key=p_event_key
    OR reversal_reference=p_reversal_reference) THEN RETURN 0; END IF;
  IF r.status='rejected' THEN RETURN 0; END IF;
  remaining_k:=LEAST(p_amount_kobo,r.amount_kobo-r.reversed_kobo-r.debt_recovery_kobo);
  IF remaining_k<=0 THEN RETURN 0; END IF;
  available_take:=LEAST(remaining_k,r.available_kobo);
  UPDATE public.referral_rewards SET available_kobo=available_kobo-available_take WHERE id=r.id;
  remaining_k:=remaining_k-available_take;
  wallet_take:=CASE WHEN r.status='approved' THEN LEAST(remaining_k,w.withdrawable_balance_kobo) ELSE 0 END;
  UPDATE public.wallets SET withdrawable_balance_kobo=withdrawable_balance_kobo-wallet_take,updated_at=now()
    WHERE user_id=r.referrer_user_id;
  remaining_k:=remaining_k-wallet_take;
  UPDATE public.referral_rewards SET
    reversed_kobo=reversed_kobo+available_take+wallet_take+remaining_k,
    status=CASE WHEN reversed_kobo+available_take+wallet_take+remaining_k+debt_recovery_kobo>=amount_kobo
      THEN 'reversed' ELSE status END WHERE id=r.id;
  IF remaining_k>0 AND r.status='approved' THEN
    INSERT INTO public.referral_reconciliation_cases(payment_reference,user_id,reversal_reference,
      original_liability_kobo,outstanding_kobo)
      VALUES(p_payment_reference,r.referrer_user_id,p_reversal_reference,remaining_k,remaining_k);
  END IF;
  INSERT INTO public.referral_reversals(payment_reference,provider_event_key,reversal_reference,amount_kobo)
    VALUES(p_payment_reference,p_event_key,p_reversal_reference,available_take+wallet_take+remaining_k);
  INSERT INTO public.wallet_financial_audit(event_key,subject_user_id,event_type,reference,details)
    VALUES('refund:'||p_event_key,r.referrer_user_id,'referral_reward_reversed',p_payment_reference,
      jsonb_build_object('reversed_kobo',available_take+wallet_take,'liability_kobo',remaining_k,
                         'reversal_reference',p_reversal_reference));
  RETURN available_take+wallet_take+remaining_k;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_resolve_reconciliation_case(
  p_admin uuid,p_case_id uuid,p_note text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.referral_reconciliation_cases%ROWTYPE;
BEGIN
  IF auth.role()<>'service_role' OR NOT public.wallet_is_verified_admin(p_admin) THEN
    RAISE EXCEPTION 'verified administrator required' USING ERRCODE='42501';
  END IF;
  IF length(trim(COALESCE(p_note,'')))<12 OR length(p_note)>1000 THEN
    RAISE EXCEPTION 'a detailed reconciliation note is required';
  END IF;
  SELECT * INTO c FROM public.referral_reconciliation_cases WHERE id=p_case_id FOR UPDATE;
  IF NOT FOUND OR c.status<>'open' OR c.outstanding_kobo<=0 THEN RETURN false; END IF;
  UPDATE public.referral_reconciliation_cases SET written_off_kobo=written_off_kobo+outstanding_kobo,
    outstanding_kobo=0,status='written_off',resolution_note=trim(p_note),
    reviewed_by=p_admin,reviewed_at=now() WHERE id=p_case_id;
  INSERT INTO public.wallet_financial_audit(actor_user_id,subject_user_id,event_type,reference,details)
    VALUES(p_admin,c.user_id,'referral_reconciliation_written_off',c.payment_reference,
      jsonb_build_object('case_id',p_case_id,'written_off_kobo',c.outstanding_kobo,'note',trim(p_note)));
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.wallet_set_pin(uuid,bytea,bytea,bytea,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_pin_failure(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_pin_success(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_unlock_session_create(uuid,bytea,timestamptz) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_unlock_session_check(uuid,bytea) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_unlock_session_revoke(uuid,bytea) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_is_verified_admin(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_update_settings(uuid,bigint,bigint,integer,boolean,integer,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_record_referral_payment(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_review_referral(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_transfer_referral(uuid,bigint,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_request_withdrawal(uuid,uuid,bigint,uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_review_withdrawal(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_mark_transfer_started(uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_apply_transfer_event(text,text,text,timestamptz,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_reverse_referral(text,text,text,bigint) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.wallet_resolve_reconciliation_case(uuid,uuid,text) FROM PUBLIC,anon,authenticated;

GRANT EXECUTE ON FUNCTION public.wallet_set_pin(uuid,bytea,bytea,bytea,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_pin_failure(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_pin_success(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_unlock_session_create(uuid,bytea,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_unlock_session_check(uuid,bytea) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_unlock_session_revoke(uuid,bytea) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_is_verified_admin(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_update_settings(uuid,bigint,bigint,integer,boolean,integer,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_record_referral_payment(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_review_referral(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_transfer_referral(uuid,bigint,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_request_withdrawal(uuid,uuid,bigint,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_review_withdrawal(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_mark_transfer_started(uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_apply_transfer_event(text,text,text,timestamptz,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_reverse_referral(text,text,text,bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.wallet_resolve_reconciliation_case(uuid,uuid,text) TO service_role;

COMMIT;
```

## Required server behavior (not SQL)

- Use Node `crypto.scrypt` with the documented parameters and `timingSafeEqual`; validate exactly four digits at the HTTP boundary. Never log PINs, hashes, raw session tokens, full account numbers, or Paystack secrets.
- PIN verification checks `locked_until` before verifying. A failed attempt calls `wallet_pin_failure`; five failures lock for 15 minutes. Successful wallet-open verification calls `wallet_pin_success`, creates a 32-byte random unlock token, stores only SHA-256(token), and sets the raw token only in a `HttpOnly; Secure; SameSite=Strict` cookie with a 10-minute max age. Every sensitive transaction route requires a fresh PIN in that request as well as the current Supabase JWT and unlock-session hash; a wallet unlock cookie alone never authorizes a transfer or withdrawal. Logout revokes sessions; auth expiry also blocks them. PIN change compares the expected old hash; reset requires a fresh verified Supabase password/session check and revokes all unlock sessions.
- Keep account numbers only in memory for Paystack account resolve + recipient creation. Persist Paystack recipient code and masked details. Bank list, resolve, recipient and transfer API calls remain server-side. Admin approval must commit before transfer initiation; use the withdrawal's stable unique `reference` as Paystack transfer reference. An uncertain Paystack response keeps funds reserved and is reconciled by reference, never retried with a new reference.
- Call `wallet_record_referral_payment` only after existing Paystack verification succeeds and `billing_history` is durably recorded. Reconcile `refund.processed`/chargeback events only after signature verification and authoritative Paystack verification; do not reverse a reward for a merely pending refund. Stale/malformed webhook events have no balance effect.
- For admin functions, verify with the current `is_chat_admin_verified` server-side route before calling service-role routines. SQL admin routines additionally validate the exact existing admin identity. Add rate limiting at PIN, bank resolve and withdrawal HTTP boundaries.
- Reconciliation cases are never silently removed. Future approved commissions pay open cases down FIFO; verified admins can write off a case only with an auditable explanation. Each Paystack reversal reference and provider event key is unique.

## Rollback / recovery plan

This is a financial schema and must not be rolled back by deleting records. Before any production rollout, take a database backup and record the current schema revision. If the app rollout must be stopped, disable withdrawals in `wallet_withdrawal_settings`, block new reward creation/transfer routes, and leave all new tables, wallet transactions, webhook event IDs, and audit rows intact. Continue accepting signed webhooks for in-flight withdrawals and reconcile any `approved`/`pending` payouts before changing code.

Only if the migration was applied and **no new financial row or PIN credential has ever been written**, a separately approved cleanup can remove the new functions/tables and `withdrawable_balance_kobo`, then restore the original wallet column-level grant and the two original wallet transaction checks. Once any rows exist, use a forward-only repair migration; do not drop financial records or reverse a balance from snapshots. Never delete or rewrite existing `wallets.balance_kobo`, `billing_history`, referral attribution, or prior transactions.

The following guarded cleanup is for that empty-state case only. It aborts if any wallet PIN, financial audit, referral, recipient, withdrawal, or transaction activity exists. It must not be run after users have used the feature.

```sql
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.wallet_pin_credentials)
     OR EXISTS (SELECT 1 FROM public.wallet_unlock_sessions)
     OR EXISTS (SELECT 1 FROM public.referral_rewards)
     OR EXISTS (SELECT 1 FROM public.wallet_bank_recipients)
     OR EXISTS (SELECT 1 FROM public.wallet_withdrawals)
     OR EXISTS (SELECT 1 FROM public.wallet_transfer_webhook_events)
     OR EXISTS (SELECT 1 FROM public.referral_reversals)
     OR EXISTS (SELECT 1 FROM public.referral_reconciliation_cases)
     OR EXISTS (SELECT 1 FROM public.wallet_financial_audit)
     OR EXISTS (SELECT 1 FROM public.wallets WHERE withdrawable_balance_kobo <> 0)
     OR EXISTS (SELECT 1 FROM public.wallet_transactions
                WHERE kind IN ('referral_transfer','withdrawal')) THEN
    RAISE EXCEPTION 'wallet migration has financial activity; use a forward-only repair';
  END IF;
END $$;

DROP FUNCTION public.wallet_resolve_reconciliation_case(uuid,uuid,text);
DROP FUNCTION public.wallet_reverse_referral(text,text,text,bigint);
DROP FUNCTION public.wallet_apply_transfer_event(text,text,text,timestamptz,text);
DROP FUNCTION public.wallet_mark_transfer_started(uuid,text);
DROP FUNCTION public.wallet_review_withdrawal(uuid,uuid,text);
DROP FUNCTION public.wallet_request_withdrawal(uuid,uuid,bigint,uuid,text);
DROP FUNCTION public.wallet_transfer_referral(uuid,bigint,text);
DROP FUNCTION public.wallet_review_referral(uuid,uuid,text);
DROP FUNCTION public.wallet_record_referral_payment(text);
DROP FUNCTION public.wallet_update_settings(uuid,bigint,bigint,integer,boolean,integer,boolean);
DROP FUNCTION public.wallet_is_verified_admin(uuid);
DROP FUNCTION public.wallet_unlock_session_revoke(uuid,bytea);
DROP FUNCTION public.wallet_unlock_session_check(uuid,bytea);
DROP FUNCTION public.wallet_unlock_session_create(uuid,bytea,timestamptz);
DROP FUNCTION public.wallet_pin_success(uuid);
DROP FUNCTION public.wallet_pin_failure(uuid);
DROP FUNCTION public.wallet_set_pin(uuid,bytea,bytea,bytea,boolean);

DROP TABLE public.wallet_transfer_webhook_events;
DROP TABLE public.referral_reversals;
DROP TABLE public.referral_reconciliation_cases;
DROP TABLE public.wallet_withdrawals;
DROP TABLE public.wallet_bank_recipients;
DROP TABLE public.referral_rewards;
DROP TABLE public.wallet_unlock_sessions;
DROP TABLE public.wallet_pin_credentials;
DROP TABLE public.wallet_financial_audit;
DROP TABLE public.wallet_referral_settings;
DROP TABLE public.wallet_withdrawal_settings;

ALTER TABLE public.wallet_transactions
  DROP CONSTRAINT wallet_transactions_kind_check,
  ADD CONSTRAINT wallet_transactions_kind_check
    CHECK (kind IN ('funding','subscription'));
ALTER TABLE public.wallet_transactions
  DROP CONSTRAINT wallet_transactions_status_check,
  ADD CONSTRAINT wallet_transactions_status_check
    CHECK (status IN ('pending','success','failed'));
ALTER TABLE public.wallets DROP COLUMN withdrawable_balance_kobo;
REVOKE SELECT (user_id,balance_kobo,currency,updated_at) ON public.wallets FROM authenticated;
GRANT SELECT ON TABLE public.wallets TO authenticated;
COMMIT;
```

## Security and financial test cases

1. Fresh schema preserves all old wallet amounts, billing rows, referral attribution, existing transaction references and subscription purchases; original funding/webhook flow still works.
2. PIN setup rejects non-four-digit input; stored row contains only random salt + scrypt output. PIN is absent from responses, logs, admin views, browser storage and audit details.
3. Wrong PIN increments exactly once; fifth failure locks for 15 minutes; locked requests do not verify; correct PIN resets count. Concurrent failures cannot bypass the threshold.
4. PIN change requires old PIN + unlocked session; reset requires verified account auth; either invalidates old unlock sessions. Expired/revoked token, another user’s token, logout and signed-out JWT all fail wallet access. A valid unlock session without a fresh transaction PIN cannot authorize a transfer or withdrawal.
5. Only verified admin can change commission rate, recurring eligibility, min, fees, withdrawal enablement, approve/reject withdrawals and approve/reject rewards. Unverified and non-admin calls fail; values outside configured bounds fail.
6. Rewarding a verified Paystack NGN charge computes configured commission once. Duplicate `charge.success`, identical event reference and RPC retry produce one reward. Failed, unverified, wrong-currency and unattributed charges produce none; self-referral remains impossible.
7. Recurring commission flag off suppresses renewal rewards; on applies the stored configured percentage. Changing settings later does not rewrite old reward snapshots.
8. Refund/chargeback pending event does not reverse. Verified processed refund reverses at most remaining commission. Available rewards are removed before withdrawable funds; already-paid amount creates a reconciliation case, never a negative wallet balance or debit from purchased funds. Duplicate reversal is idempotent; later approved commissions settle open liabilities first.
9. Parallel referral transfers whose sum exceeds available earnings cannot overspend; replay of the same reference is idempotent; same reference with mismatched user/amount fails; partial and full transfer ledger totals reconcile.
10. Withdrawal below minimum, disabled payout, insufficient withdrawable funds, inactive/foreign recipient, invalid fee and idempotency-key payload mismatch fail without debit. Concurrent requests cannot exceed balance. Rejected request restores exactly once.
11. Admin approval is required before Paystack transfer initiation. Paystack timeout/ambiguous result retains reservation and retries use the same reference. Only signed webhook plus verified transfer reference updates status.
12. Malformed webhook does not consume event key. Duplicate returns duplicate. Event is row-locked before key insert. Out-of-order pending after success is recorded stale with no state change; failed then reversed does not credit twice; reversal after success restores the reserved amount once.
13. Audit rows exist for PIN lifecycle, settings, referral reward decisions/transfers, withdrawal decisions, webhook outcomes and reconciliation; sensitive values are not included.
14. Test Paystack test-mode bank resolution, recipient creation, approval, transfer success/failure/reversal, webhook signature rejection and idempotent retries. No live transfer test.

## Review status

The SQL and operational design have been reviewed against the inspected schema and the requested controls. Recurring charges are identified as later successful Paystack NGN subscription billing rows for the same user; that relies on the current verified-payment path being the only writer of successful Paystack subscription rows. The admin reconciliation route is explicit and audited. The proposal remains **not applied and not database-validated**: no SQL was executed, because explicit approval is still required. Before any production application, validate syntax and behavior against a disposable/staging schema snapshot, then obtain explicit approval. No destructive rollback is permitted after financial rows are written.
