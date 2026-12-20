import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

interface MiniSiteHeaderProps {
  backTo?: string;
  backLabel?: string;
}

/** Green mini-site bar with the HomeRentin logo centred on every screen. */
const MiniSiteHeader = ({ backTo = '/', backLabel = 'All rooms' }: MiniSiteHeaderProps) => (
  <header className="sticky top-0 z-40 bg-kisu-green text-white shadow-sm">
    <div className="mx-auto grid w-full max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-2.5 sm:px-5">
      <Link
        to={backTo}
        className="inline-flex min-w-0 items-center gap-1 justify-self-start rounded-lg px-1.5 py-1 text-sm font-medium transition-colors hover:bg-white/10"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" />
        <span className="truncate">{backLabel}</span>
      </Link>

      <Link to="/" className="justify-self-center" aria-label="HomeRentin home">
        <img
          src="/newlogo-homerentinn.png"
          alt="HomeRentin"
          className="block h-9 w-auto max-w-[135px] object-contain sm:h-10 sm:max-w-[165px]"
        />
      </Link>

      <span aria-hidden="true" className="justify-self-end" />
    </div>
  </header>
);

export default MiniSiteHeader;
