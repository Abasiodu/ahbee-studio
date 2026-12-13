import { LegalLayout } from "@/components/legal/legal-layout";

export default function RefundPolicyPage() {
  return (
    <LegalLayout title="Refund Policy" lastUpdated="13 December 2026">
      <section>
        <h2>1. Introduction</h2>
        <p>
          This Refund Policy explains how refunds work for paid Ahbee AI subscriptions. It forms part of our{" "}
          <a href="/terms">Terms of Service</a>. Ahbee AI is operated by Ahbee Agency and available at{" "}
          <a href="https://ai.ahbeeagency.com">https://ai.ahbeeagency.com</a>.
        </p>
        <p>
          Because Ahbee AI provides immediate access to digital subscription services, refunds are limited to the
          situations described below. Nothing in this policy promises unconditional refunds, and nothing in it
          removes any rights you may have under applicable law.
        </p>
      </section>

      <section>
        <h2>2. Subscriptions and Recurring Billing</h2>
        <p>
          Paid plans (currently &ldquo;Growth&rdquo; and &ldquo;Business Pro&rdquo;) are billed monthly through
          Paddle, our payment processor and merchant of record. Your subscription renews automatically at the start
          of each billing period until you cancel. The free plan is not charged and is not eligible for refunds.
        </p>
      </section>

      <section>
        <h2>3. Cancellation vs. Refund — An Important Distinction</h2>
        <ul>
          <li>
            <strong>Cancelling</strong> stops future recurring charges. Your paid access continues until the end of
            the current paid billing period, after which your account moves to the free plan.
          </li>
          <li>
            <strong>A refund</strong> is a return of money already paid for a billing period. Cancelling a
            subscription does not automatically refund the current period, and requesting a refund does not cancel
            your subscription unless you also cancel it.
          </li>
        </ul>
        <p>
          To avoid future charges, please cancel before your next renewal date in your account settings (Settings →
          Subscription &amp; billing), or contact us at <a href="mailto:info@ahbeeagency.com">info@ahbeeagency.com</a>{" "}
          for help.
        </p>
      </section>

      <section>
        <h2>4. Refund Eligibility</h2>
        <p>We may issue a refund in the following circumstances:</p>
        <ul>
          <li>
            <strong>Duplicate or accidental charges</strong> — for example, the same subscription charged twice for
            the same period, or a charge made after you had already cancelled and the cancellation was confirmed.
          </li>
          <li>
            <strong>Charges caused by a billing error on our side</strong> — for example, being charged for a plan
            you did not select, or charged after a failed payment had already been resolved.
          </li>
          <li>
            <strong>Extended service interruptions</strong> — if the Service is unavailable for a prolonged period
            due to a fault on our side, we may issue a partial credit or refund for the affected period at our
            discretion.
          </li>
          <li>
            <strong>Other cases required by applicable law</strong> or agreed by us in writing.
          </li>
        </ul>
        <p>
          Except as described above, payments for a billing period that has already been provided are generally not
          refundable. In particular, we do not refund subscription fees solely because you changed your mind after
          using the Service during a paid period, or because you forgot to cancel before renewal — although you may
          still cancel to prevent future charges.
        </p>
        <p>
          <em>
            [Placeholder — to be confirmed by Ahbee Agency: whether a short cooling-off window (for example, a
            defined number of days after a first paid subscription, subject to usage conditions) should be offered,
            and its exact terms.]
          </em>
        </p>
      </section>

      <section>
        <h2>5. Failed Payments</h2>
        <p>
          If a payment fails (for example, an expired card), Paddle may retry the charge. If payment cannot be
          completed, your paid features may be suspended or your account downgraded to the free plan. A failed
          payment is not a refund event, and no refund is due for periods that were not successfully paid for. If
          you believe a failed-payment charge was taken in error, contact us using the procedure in section 7.
        </p>
      </section>

      <section>
        <h2>6. Service Interruptions</h2>
        <p>
          Brief interruptions for maintenance, updates or third-party outages do not normally qualify for a refund.
          If an interruption caused by our systems prevents you from using a paid feature for a prolonged period, we
          may, at our discretion, extend your billing period or issue a partial refund for the affected time. We will
          communicate significant incidents through the Service where reasonably practicable.
        </p>
      </section>

      <section>
        <h2>7. How to Request a Refund</h2>
        <ol className="list-decimal pl-6 space-y-1.5 mb-3">
          <li>
            Email us at <a href="mailto:info@ahbeeagency.com">info@ahbeeagency.com</a> from the email address on your
            Ahbee AI account.
          </li>
          <li>
            Include your account email, the plan and charge date in question, and a brief explanation (for example,
            duplicate charge or charge after cancellation).
          </li>
          <li>
            We will review your request and respond within a reasonable timeframe. Because Paddle processes payments
            as merchant of record, approved refunds are issued through Paddle to your original payment method.
          </li>
          <li>
            If your request is approved, the time for funds to appear depends on your bank or card issuer after
            Paddle processes the refund.
          </li>
        </ol>
        <p>
          Please submit refund requests promptly after the charge in question so we can investigate while records are
          readily available.
        </p>
        <p>
          <em>
            [Placeholder — to be confirmed: the maximum timeframe within which refund requests must be submitted, if
            Ahbee Agency wishes to publish one.]
          </em>
        </p>
      </section>

      <section>
        <h2>8. Chargebacks</h2>
        <p>
          If you dispute a charge with your bank, please contact us first using section 7 — we can usually resolve
          billing errors faster directly. A chargeback does not cancel your subscription; if a chargeback occurs, we
          may suspend paid features until the matter is resolved.
        </p>
      </section>

      <section>
        <h2>9. Changes to This Policy</h2>
        <p>
          We may update this Refund Policy from time to time. The version published on this page is the current
          version, and changes apply to charges made after they take effect unless stated otherwise.
        </p>
      </section>

      <section>
        <h2>10. Contact Us</h2>
        <p>
          Ahbee Agency — operator of Ahbee AI
          <br />
          Website: <a href="https://ai.ahbeeagency.com">https://ai.ahbeeagency.com</a>
          <br />
          Email: <a href="mailto:info@ahbeeagency.com">info@ahbeeagency.com</a>
          <br />
          Country: Nigeria
        </p>
      </section>
    </LegalLayout>
  );
}
