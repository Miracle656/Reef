import { Redirect } from "expo-router";
import { useAuth } from "@/lib/auth";

/** A page of the wallet, opened with no wallet on this phone: the first screen has the way in. While the phone is still looking for one, nothing. */
export function ToWelcome() {
  return useAuth().known ? <Redirect href="/" /> : null;
}
