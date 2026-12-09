/**
 * The two-door start screen is only for visitors with no family context:
 * no loaded roster, no shared family page, not inside the Discord Activity,
 * no explicit "track" choice, and no saved or waitlisted families on their account.
 */
export function shouldShowStartScreen(input: {
  hasActiveRoster: boolean;
  hasInitialFamily: boolean;
  isDiscordActivity: boolean;
  startChoice: "track" | null;
  hasSavedFamilies: boolean;
}): boolean {
  return (
    !input.hasActiveRoster &&
    !input.hasInitialFamily &&
    !input.isDiscordActivity &&
    input.startChoice === null &&
    !input.hasSavedFamilies
  );
}

/** User-facing copy for `?authError=` codes set by the Steam and Discord auth routes. */
export function authErrorMessage(code: string | null): string | null {
  if (!code) return null;
  switch (code) {
    case "discord_cancelled":
      return "Discord sign-in was cancelled. Try again when you're ready.";
    case "steam_failed":
      return "Steam sign-in could not be verified. Please try again.";
    case "discord_not_configured":
      return "Discord web sign-in is not configured on this server yet.";
    case "discord_rate_limited":
      return "Too many sign-in attempts. Wait a minute and try again.";
    case "db_unavailable":
      return "The server couldn't reach its database. Try again in a moment.";
    case "discord_failed":
    case "discord_state_invalid":
    case "discord_link_failed":
      return "Discord sign-in or linking could not be verified. Please try again.";
    default:
      return "Sign-in didn't complete. Please try again.";
  }
}
