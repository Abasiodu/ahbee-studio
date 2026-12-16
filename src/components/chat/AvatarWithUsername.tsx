"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

type AvatarWithUsernameProps = {
  username: string | null;
  avatarUrl: string | null;
  fullName?: string | null;
  email?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
};

export function AvatarWithUsername({
  username,
  avatarUrl,
  fullName,
  email,
  size = "md",
  className,
}: AvatarWithUsernameProps) {
  const sizeClasses = {
    sm: "h-6 w-6 text-xs",
    md: "h-8 w-8 text-sm",
    lg: "h-10 w-10 text-base",
  };

  const displayName = username || fullName || email?.split("@")[0] || "User";
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "U";

  return (
    <Avatar className={sizeClasses[size]} {...(className ? { className } : {})}>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt={displayName} /> : null}
      <AvatarFallback className="bg-orange-500/10 text-orange-600 font-semibold">
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}
