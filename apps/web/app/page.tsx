import { connection } from "next/server";
import { Start } from "@/components/start";

export default async function Page() {
  await connection(); // read the key when the page is opened, not when the image is built
  return <Start mapsKey={process.env.GOOGLE_MAPS_API_KEY ?? ""} />;
}
