"use client";

import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/ui/use-toast";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/password-input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  User,
  Mail,
  Lock,
  Camera,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Building2,
} from "lucide-react";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

function initials(name?: string | null, email?: string | null) {
  const source = (name || "").trim();
  if (source) {
    return source
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("");
  }
  return (email?.[0] || "A").toUpperCase();
}

export default function ProfilePage() {
  const { user, profile, updateProfile, updatePassword, updateEmail, refreshProfile } =
    useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fullName, setFullName] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [role, setRole] = useState("");
  const [email, setEmail] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [countryName, setCountryName] = useState("");

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingCountry, setSavingCountry] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  // Hydrate the form from the saved profile once it loads. The ref guard
  // prevents a later profile refresh from overwriting edits the user is
  // currently typing (e.g. after an email-change confirmation refresh).
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (profile && !hydratedRef.current) {
      hydratedRef.current = true;
      setFullName(
        profile.full_name ||
          [profile.first_name, profile.last_name].filter(Boolean).join(" ")
      );
      setAgencyName(profile.agency_name || "");
      setRole(profile.role || "Agency Owner");
      setAvatarUrl(profile.avatar_url || null);
    }
    if (user?.email) setEmail(user.email);
    void supabase.auth.getUser().then(({ data }) => {
      const registeredCountry = data.user?.user_metadata?.country_name;
      if (typeof registeredCountry === "string") setCountryName(registeredCountry);
    });
  }, [profile, user]);

  if (!user) return null;

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast({
        title: "Invalid file",
        description: "Please choose an image file (JPG, PNG, WebP…).",
        variant: "destructive",
      });
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast({
        title: "File too large",
        description: "Profile pictures must be 2 MB or smaller.",
        variant: "destructive",
      });
      return;
    }

    setUploadingAvatar(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const path = `${user.id}/avatar-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, cacheControl: "3600" });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      const publicUrl = data.publicUrl;

      const { error } = await updateProfile({ avatar_url: publicUrl });
      if (error) throw error;
      hydratedRef.current = true;
      setAvatarUrl(publicUrl);
      toast({ title: "Profile picture updated" });
    } catch (err: any) {
      toast({
        title: "Upload failed",
        description: err?.message || "Could not upload your profile picture.",
        variant: "destructive",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    try {
      const { error } = await updateProfile({ avatar_url: null });
      if (error) throw error;
      hydratedRef.current = true;
      setAvatarUrl(null);
      toast({ title: "Profile picture removed" });
    } catch (err: any) {
      toast({
        title: "Could not remove picture",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    if (!fullName.trim()) {
      setProfileError("Full name cannot be empty.");
      return;
    }
    setSavingProfile(true);
    const { error } = await updateProfile({
      full_name: fullName.trim(),
      agency_name: agencyName.trim() || null,
      role,
    });
    setSavingProfile(false);
    hydratedRef.current = true;
    if (error) {
      setProfileError(error.message || "Could not save your profile. Please try again.");
      return;
    }
    setProfileSuccess("Your profile has been saved.");
  };

  const handleSaveCountry = async (e: React.FormEvent) => {
    e.preventDefault();
    const country = countryName.trim();
    if (!country || country.length > 100) {
      toast({ title: "Enter a valid country name", variant: "destructive" });
      return;
    }
    setSavingCountry(true);
    const { error } = await supabase.auth.updateUser({ data: { country_name: country } });
    setSavingCountry(false);
    toast(error
      ? { title: "Country not saved", description: error.message, variant: "destructive" }
      : { title: "Registered country updated" });
  };

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    const next = email.trim().toLowerCase();
    if (!next || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      setProfileError("Please enter a valid email address.");
      return;
    }
    if (next === user.email?.toLowerCase()) {
      setProfileError("That is already your current email address.");
      return;
    }
    setSavingEmail(true);
    const { error } = await updateEmail(next);
    setSavingEmail(false);
    if (error) {
      setProfileError(error.message || "Could not start the email change.");
      return;
    }
    setProfileSuccess(
      "Confirmation email sent. Your email address will change once you confirm via the link in your inbox."
    );
    void refreshProfile();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);
    if (newPassword.length < 8) {
      setPasswordError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    setSavingPassword(true);
    const { error } = await updatePassword(newPassword);
    setSavingPassword(false);
    if (error) {
      setPasswordError(error.message || "Could not change your password.");
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setPasswordSuccess("Your password has been changed successfully.");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Profile</h1>
        <p className="text-muted-foreground">
          Manage your personal account information
        </p>
      </div>

      {/* Identity / avatar */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5 text-orange-500" /> Personal information
          </CardTitle>
          <CardDescription>
            Your name, company/brand and profile picture. Only you can edit this record.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <Avatar className="h-20 w-20">
              {avatarUrl ? <AvatarImage src={avatarUrl} alt="Profile picture" /> : null}
              <AvatarFallback className="bg-orange-500/10 text-lg font-semibold text-orange-600">
                {initials(fullName, user.email)}
              </AvatarFallback>
            </Avatar>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                >
                  {uploadingAvatar ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="mr-2 h-4 w-4" />
                  )}
                  {avatarUrl ? "Change picture" : "Upload picture"}
                </Button>
                {avatarUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleRemoveAvatar}
                    disabled={uploadingAvatar}
                  >
                    Remove
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                JPG, PNG or WebP, up to 2 MB.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarChange}
              />
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="fullName">Full name</Label>
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Smith"
                  autoComplete="name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="agencyName">
                  <Building2 className="mr-1 inline h-3.5 w-3.5" /> Company/Brand name
                </Label>
                <Input
                  id="agencyName"
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  placeholder="Ahbee Agency"
                  autoComplete="organization"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="account-role">Account role</Label>
                <Select value={role} onValueChange={setRole}>
                  <SelectTrigger id="account-role">
                    <SelectValue placeholder="Choose your role" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Agency Owner">Company / Agency Owner</SelectItem>
                    <SelectItem value="Manager">Manager</SelectItem>
                    <SelectItem value="Assistant">Assistant</SelectItem>
                    <SelectItem value="Marketer">Marketer</SelectItem>
                    <SelectItem value="Designer">Designer</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end gap-2 pb-2 text-sm">
                <span className="text-muted-foreground">Member since:</span>
                <span className="font-medium">
                  {profile?.created_at
                    ? new Date(profile.created_at).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })
                    : "N/A"}
                </span>
              </div>
            </div>

            {profileError && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{profileError}</p>
              </div>
            )}
            {profileSuccess && (
              <div className="flex items-start gap-2 rounded-lg border border-green-500/40 bg-green-500/10 p-3 text-sm text-green-700 dark:text-green-400">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{profileSuccess}</p>
              </div>
            )}

            <Button type="submit" disabled={savingProfile} className="w-full sm:w-auto">
              {savingProfile && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save profile changes
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Registered country</CardTitle>
          <CardDescription>Wallet display currency is based on this account country, not your IP address.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveCountry} className="flex flex-col gap-3 sm:flex-row">
            <div className="flex-1 space-y-2">
              <Label htmlFor="country-name">Country</Label>
              <Input id="country-name" autoComplete="country-name" value={countryName} onChange={(event) => setCountryName(event.target.value)} maxLength={100} required />
            </div>
            <Button type="submit" variant="outline" disabled={savingCountry} className="sm:self-end">
              {savingCountry && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save country
            </Button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">Nigeria uses NGN. Other countries use USD wallet values and can use referral earnings for subscriptions; manual bank withdrawals are currently available only to Nigerian affiliates.</p>
        </CardContent>
      </Card>

      {/* Email */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-orange-500" /> Email address
          </CardTitle>
          <CardDescription>
            Changing your email sends a confirmation link. Your current address stays
            active until you confirm the new one.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveEmail} className="flex flex-col gap-3 sm:flex-row">
            <div className="flex-1 space-y-2">
              <Label htmlFor="email" className="sr-only">
                Email address
              </Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>
            <Button type="submit" variant="outline" disabled={savingEmail}>
              {savingEmail && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Update email
            </Button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">
            Current sign-in email: {user.email}
          </p>
        </CardContent>
      </Card>

      {/* Password */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-orange-500" /> Change password
          </CardTitle>
          <CardDescription>
            Use at least 8 characters. You will stay signed in on this device.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="newPassword">New password</Label>
                <PasswordInput
                  id="newPassword"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm new password</Label>
                <PasswordInput
                  id="confirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                />
              </div>
            </div>

            {passwordError && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{passwordError}</p>
              </div>
            )}
            {passwordSuccess && (
              <div className="flex items-start gap-2 rounded-lg border border-green-500/40 bg-green-500/10 p-3 text-sm text-green-700 dark:text-green-400">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{passwordSuccess}</p>
              </div>
            )}

            <Button type="submit" disabled={savingPassword} className="w-full sm:w-auto">
              {savingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Change password
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
