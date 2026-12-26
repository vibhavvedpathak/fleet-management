import { expect, test } from "@playwright/test";
import { API, SIMULATOR, signInDispatcher, signInWithFakeMap } from "./helpers.js";

const A = "dispatcher@saffronkite.example";
const B = "dispatcher@monsoonbasket.example";

test("vehicles update by themselves, and each company gets only its own", async ({ page, browser }) => {
  const second = await (await browser.newContext()).newPage();
  const [a, b] = await Promise.all([signInDispatcher(page, A), signInDispatcher(second, B)]);
  await expect(page.getByRole("button", { name: /^E-bike 1 / })).toBeVisible();

  const trackers = async (authorization: string) => {
    const answer = await page.request.get(`${API}/vehicles`, { headers: { authorization } });
    const { vehicles } = (await answer.json()) as { vehicles: { tracker_id: string | null }[] };
    return vehicles.flatMap((v) => v.tracker_id ?? []);
  };
  const [ofA, ofB] = [await trackers(a), await trackers(b)];
  expect(ofA.length).toBeGreaterThan(0);
  expect(ofA.every((id) => id.startsWith("west-"))).toBe(true);
  expect(ofB.length).toBeGreaterThan(0);
  expect(ofB.every((id) => id.startsWith("east-"))).toBe(true);

  // Without a reload, "12 s ago" must become a small number again when the next reading arrives.
  const { interval_s: before } = (await (await page.request.get(`${SIMULATOR}/api/config`)).json()) as {
    interval_s: number;
  };
  await page.request.put(`${SIMULATOR}/api/interval`, { data: { seconds: 10 } });
  try {
    const seconds = async () => {
      const row = await page.getByRole("button", { name: /^E-bike 1 / }).innerText();
      return Number(/(\d+) s ago/.exec(row)?.[1] ?? 999);
    };
    await expect.poll(seconds, { timeout: 25_000 }).toBeGreaterThanOrEqual(5);
    await expect.poll(seconds, { timeout: 25_000 }).toBeLessThan(5);
  } finally {
    await page.request.put(`${SIMULATOR}/api/interval`, { data: { seconds: before } });
  }
});

test("each filter shows a count and changes both the list and the map", async ({ page }) => {
  await signInWithFakeMap(page, A);
  const rows = page.getByRole("region", { name: "Vehicles" }).getByRole("listitem");
  const markers = page.locator("gmp-advanced-marker");
  await expect(rows).toHaveCount(14);
  await expect(markers).toHaveCount(14);

  const filters = page.getByRole("group", { name: "Filter by status" });
  for (const status of ["Parked", "In delivery", "In repair"]) {
    const chip = filters.getByRole("button", { name: status });
    await chip.click();
    // Vehicles keep moving during the test, so compare the three numbers at the same moment.
    await expect(async () => {
      const count = Number(/\d+$/.exec(await chip.innerText())?.[0]);
      expect(await rows.count()).toBe(count);
      expect(await markers.count()).toBe(count);
    }).toPass({ timeout: 10_000 });
    await expect(rows.filter({ hasNotText: status })).toHaveCount(0);
    await chip.click();
  }

  // Choosing a marker opens that vehicle in the list.
  await page.locator('gmp-advanced-marker[title^="Refrigerated EV 1:"]').click();
  await expect(page.getByRole("button", { name: /^Refrigerated EV 1 / })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Cargo door")).toBeVisible();
});

test("add a vehicle without a tracker, then change it", async ({ page }) => {
  await signInDispatcher(page, A);
  const name = `E2E test ${Date.now()}`;
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel(/Highest load/).fill("15");
  await page.getByLabel(/Battery size/).fill("0.85");
  await page.getByLabel("Tracker ID").fill("east-bike-001"); // belongs to the other company
  await page.getByRole("button", { name: "Save vehicle" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("already used by another vehicle");
  await page.getByLabel("Tracker ID").fill("");
  await page.getByRole("button", { name: "Save vehicle" }).click();

  const row = page.getByRole("button", { name: new RegExp(name) });
  await expect(row).toContainText("No signal");
  await expect(row).toContainText("never reported");
  await row.click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel(/Highest load/).fill("12");
  await page.getByRole("button", { name: "Save vehicle" }).click();
  await expect(page.getByText("12 kg")).toBeVisible();
});

test("a problem with Google never stops the vehicle list", async ({ page }) => {
  await signInWithFakeMap(page, A, { broken: true });
  await expect(page.getByText("The map could not load")).toBeVisible();
  await expect(page.getByRole("button", { name: /^E-bike 1 / })).toBeVisible();
});

test("after a lost connection the dashboard says so, and catches up by itself", async ({ page }) => {
  let online = true;
  let cut = () => {};
  await page.routeWebSocket(/\/live$/, (socket) => {
    if (!online) return void socket.close();
    const server = socket.connectToServer();
    cut = () => {
      void server.close();
      void socket.close();
    };
  });
  await signInDispatcher(page, A);
  const vehicle = page.getByRole("button", { name: /^E-bike 1 / });
  const notice = page.getByText("Live updates are paused");
  await expect(vehicle).toBeVisible();
  await expect(notice).toBeHidden();

  online = false;
  cut();
  await expect(notice).toBeVisible();
  await expect(vehicle).toBeVisible(); // the last known data stays on screen

  online = true;
  await expect(notice).toBeHidden({ timeout: 20_000 });
});

test("a vehicle that stays silent for three minutes shows no signal", async ({ page }) => {
  await page.clock.install();
  await signInDispatcher(page, A);
  const vehicle = page.getByRole("button", { name: /^E-bike 1 / });
  await expect(vehicle).toBeVisible();
  await expect(vehicle).not.toContainText("No signal");
  await page.clock.fastForward("04:00"); // four minutes later, without waiting for them
  await expect(vehicle).toContainText("No signal");
  await vehicle.click();
  await expect(page.getByText("These values are old")).toBeVisible();
});
