import { expect, test, type Browser } from "@playwright/test";
import { API, signIn, signInDispatcher } from "./helpers.js";

async function dispatcher(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  return { page, authorization: await signInDispatcher(page, email) };
}

test("two companies stay apart, on screen and through the api", async ({ browser }) => {
  const a = await dispatcher(browser, "dispatcher@saffronkite.example");
  const b = await dispatcher(browser, "dispatcher@monsoonbasket.example");
  await expect(a.page.getByText("Saffron Kite")).toBeVisible();
  await expect(b.page.getByText("Monsoon Basket")).toBeVisible();
  await expect(a.page.getByText("Mumbai", { exact: true })).toBeVisible();
  await expect(a.page.getByRole("combobox", { name: "City" })).toHaveCount(0); // one city, no picker

  // Company A adds a city by itself.
  const name = `E2E test ${Date.now()}`;
  await a.page.getByRole("button", { name: "Add city" }).click();
  await a.page.getByLabel("Name").fill(name);
  await expect(a.page.getByLabel("Time zone")).toHaveValue("Asia/Kolkata"); // from the current city
  await a.page.getByLabel("Time zone").fill("India");
  await a.page.getByLabel(/Map centre/).fill("18.5204, 73.8567");
  await a.page.getByLabel(/Usual speed/).fill("22");
  await a.page.getByLabel(/Rush-hour speed/).fill("16");
  await a.page.getByLabel(/Rush hours/).fill("8-11, 17-21");
  await a.page.getByRole("button", { name: "Save city" }).click();
  await expect(a.page.getByRole("dialog").getByRole("alert")).toContainText("Unknown time zone");
  await a.page.getByLabel("Time zone").fill("Asia/Kolkata");
  await a.page.getByRole("button", { name: "Save city" }).click();
  const picker = a.page.getByRole("combobox", { name: "City" }); // now there are two
  await expect(picker.locator("option:checked")).toHaveText(name);
  await expect(a.page.getByText(`No vehicles in ${name} yet`)).toBeVisible();

  // Company B sees nothing of it, on screen or with its own login directly at the api.
  await b.page.reload();
  await expect(b.page.getByText("Mumbai", { exact: true })).toBeVisible();
  await expect(b.page.getByRole("combobox", { name: "City" })).toHaveCount(0);
  const namesFor = async (authorization: string) => {
    const answer = await a.page.request.get(`${API}/cities`, { headers: { authorization } });
    return ((await answer.json()) as { name: string }[]).map((city) => city.name);
  };
  expect(await namesFor(a.authorization)).toContain(name);
  expect(await namesFor(b.authorization)).toEqual(["Mumbai"]);
});

test("a rider does not get the dispatcher dashboard", async ({ page }) => {
  await signIn(page, "rider@saffronkite.example");
  await expect(page.getByText("You are signed in as a rider of Saffron Kite")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add city" })).toHaveCount(0);
});

test("a wrong password is refused, and signing out really signs out", async ({ page }) => {
  await signIn(page, "dispatcher@saffronkite.example");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
  await page.getByRole("textbox", { name: "Email" }).fill("dispatcher@saffronkite.example");
  const password = page.getByRole("textbox", { name: "Password" });
  if (!(await password.isVisible())) await page.getByRole("button", { name: "Sign In" }).click();
  await password.fill("wrong-password");
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page.getByText(/Invalid/)).toBeVisible();
});
