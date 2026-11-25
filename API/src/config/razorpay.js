import Razorpay from "razorpay";
import { env } from "./env.js";

let client;

export function getRazorpay() {
  if (!client) client = new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });
  return client;
}

/** Test seam: inject a fake gateway client. */
export function setRazorpayClient(fake) {
  client = fake;
}
