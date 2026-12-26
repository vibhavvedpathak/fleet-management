// Signing in with Keycloak. The user types the password on Keycloak's page, so our app never sees it.
import Keycloak from "keycloak-js";

let keycloak: Keycloak | undefined;
let started: Promise<boolean> | undefined;

/** Sends the browser to the login page if nobody is signed in. Safe to call more than once. */
export function startLogin(): Promise<boolean> {
  keycloak ??= new Keycloak({
    url: process.env.NEXT_PUBLIC_LOGIN_URL ?? "http://localhost:8080",
    realm: "fleet",
    clientId: "fleet-web",
  });
  started ??= keycloak.init({ onLoad: "login-required", pkceMethod: "S256", checkLoginIframe: false });
  return started;
}

/** The token that proves who is calling. It lives for 5 minutes, so it is renewed when nearly expired. */
export async function currentToken(): Promise<string> {
  await startLogin();
  try {
    await keycloak!.updateToken(30);
  } catch {
    await keycloak!.login(); // the login itself has ended, so sign in again
  }
  return keycloak!.token ?? "";
}

export function signOut(): void {
  void keycloak?.logout({ redirectUri: window.location.origin });
}
