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

/** localStorage flag: "1" when the last account check found a saved or waitlisted family. */
export const HAS_FAMILY_STORAGE_KEY = "sft_has_family";

/** localStorage: the name of the visitor's family, for the loading screen. */
export const FAMILY_NAME_STORAGE_KEY = "sft_family_name";

declare global {
  interface Window {
    /** The account check, already asked for by the head script. */
    __sftMe?: Promise<Response>;
  }
}

/**
 * Attribute set on <html> while the start screen should stay hidden until the
 * account check finishes. Without it, the start screen is in the static HTML
 * and visible on first paint instead of behind a loading screen.
 */
export const START_HOLD_ATTR = "data-sft-start-hold";

/**
 * Inline <head> script. It holds the start screen back (loading screen instead) only
 * when the visitor is likely to skip it: a returning account with a family,
 * the post-sign-in `?start=track` step, or the Discord Activity. Everyone else,
 * including every first-time visitor and crawler, gets the start screen at once.
 * For a returning account it also names their family on the loading screen, and on
 * `paths` (the dashboard's own pages) asks who they are before the page's code has loaded.
 */
export function buildStartScreenInitScript(paths: readonly string[] = []): string {
  return `(function(){try{var s=window.location.search||"";var h=window.location.hostname||"";var hold=/[?&]start=track(&|$)/.test(s)||/[?&]frame_id=/.test(s)||/\\.discordsays\\.com$/.test(h);if(!hold){try{hold=window.localStorage.getItem(${JSON.stringify(
    HAS_FAMILY_STORAGE_KEY
  )})==="1";}catch(e){}}if(hold){document.documentElement.setAttribute(${JSON.stringify(
    START_HOLD_ATTR
  )},"");if(${JSON.stringify(paths)}.indexOf(window.location.pathname)>=0){try{var n=window.localStorage.getItem(${JSON.stringify(
    FAMILY_NAME_STORAGE_KEY
  )});if(n)document.documentElement.style.setProperty("--sft-family",JSON.stringify(n));}catch(e){}if(!/\\.discordsays\\.com$/.test(h)&&!/[?&]frame_id=/.test(s)){window.__sftMe=fetch("/api/me/families");window.__sftMe.catch(function(){});}}}}catch(e){}})();`;
}

/** Whether an `/api/me/families` response means the start screen will be skipped. */
export function responseHasSavedFamily(d: {
  activeFamily?: unknown;
  waitlistedIn?: unknown[];
}): boolean {
  return Boolean(d.activeFamily) || (d.waitlistedIn?.length ?? 0) > 0;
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
