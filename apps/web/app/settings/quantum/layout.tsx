import { about } from "@/lib/cards";

/** What a link to quantum-safe signing shows. */
export const metadata = about("quantum");

export default function QuantumLayout({ children }: { children: React.ReactNode }) {
  return children;
}
