import { expect, type Page } from "@playwright/test";

export const API = "http://localhost:8000";
export const SIMULATOR = "http://localhost:4000";

export async function signIn(page: Page, email: string) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  const password = page.getByRole("textbox", { name: "Password" });
  // Keycloak may ask for the email first and the password on the next page.
  if (!(await password.isVisible())) await page.getByRole("button", { name: "Sign In" }).click();
  await password.fill("demo1234");
  await page.getByRole("button", { name: "Sign In" }).click();
}

/** Signs a dispatcher in and returns the login header, so a test can also call the api directly. */
export async function signInDispatcher(page: Page, email: string): Promise<string> {
  const apiCall = page.waitForRequest((r) => r.url() === `${API}/me` && r.method() === "GET");
  await signIn(page, email);
  const authorization = (await (await apiCall).allHeaders())["authorization"] ?? "";
  await expect(page.getByRole("heading", { name: "Vehicles" })).toBeVisible();
  return authorization;
}

/**
 * Signs in with a small stand-in for Google's map, so tests need no key and use up no map loads.
 * It only remembers markers; it proves nothing about how the real map looks.
 */
export async function signInWithFakeMap(page: Page, email: string, { broken = false } = {}) {
  await page.route("https://maps.googleapis.com/**", (route) =>
    broken
      ? route.abort()
      : route.fulfill({ contentType: "text/javascript", body: `(${fakeGoogleMaps.toString()})()` }),
  );
  // The page carries the key from .env, which is empty on many computers. Write a made-up one over it.
  await page.addInitScript(() => {
    type Chunk = [number, string?];
    const chunks: Chunk[] = [];
    let add: (...items: Chunk[]) => number = Array.prototype.push;
    const withKey = ([kind, text]: Chunk): Chunk => [kind, text?.replace(/"mapsKey":"[^"]*"/, '"mapsKey":"fake-key"')];
    Object.defineProperty(chunks, "push", {
      get: () => (...items: Chunk[]) => add.apply(chunks, items.map(withKey)),
      set: (next: typeof add) => (add = next),
    });
    Object.assign(window, { __next_f: chunks }); // Next.js delivers the page's data through this list
  });
  await signInDispatcher(page, email);
}

function fakeGoogleMaps() {
  class Events {
    addListener() {
      return { remove() {} };
    }
    set() {}
    setOptions() {}
  }
  class FakeMap extends Events {
    constructor(private box: HTMLElement) {
      super();
    }
    getDiv = () => this.box;
    getMapCapabilities = () => ({ isAdvancedMarkersAvailable: true });
    getRenderingType = () => "RASTER";
    panTo() {}
    setZoom() {}
    moveCamera() {}
    setTilt() {}
    setHeading() {}
  }
  class AdvancedMarkerElement extends HTMLElement {
    position: unknown;
    set map(map: FakeMap | null) {
      if (map) map.getDiv().append(this);
      else this.remove();
    }
    set content(content: Element) {
      this.replaceChildren(content);
    }
    get content(): Element | null {
      return this.firstElementChild;
    }
    connectedCallback() {
      this.onclick = () => this.dispatchEvent(new Event("gmp-click"));
    }
    addListener(name: string, run: () => void) {
      this.addEventListener(name, run);
      return { remove: () => this.removeEventListener(name, run) };
    }
  }
  customElements.define("gmp-advanced-marker", AdvancedMarkerElement);
  const maps = {
    Map: FakeMap,
    marker: { AdvancedMarkerElement },
    event: {
      addListener: (on: AdvancedMarkerElement, name: string, run: () => void) => on.addListener(name, run),
      clearInstanceListeners() {},
    },
    Settings: { getInstance: () => ({}) },
    ColorScheme: {},
    RenderingType: {},
    version: "fake",
    importLibrary: async () => ({ ...maps, AdvancedMarkerElement }),
  };
  // The loader has already made google.maps and waits for this callback.
  const google = (window as unknown as { google: { maps: { __ib__(): void } } }).google;
  Object.assign(google.maps, maps);
  google.maps.__ib__();
}
