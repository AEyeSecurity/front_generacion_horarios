import { NavBar } from "@/components/navigation";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="sticky top-0 z-50"><NavBar /></div>
      <main className="w-full">{children}</main>
    </>
  );
}
