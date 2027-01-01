import Image from 'next/image';
import onDark from '@/assets/logo-on-dark.svg';
import onLight from '@/assets/logo-on-light.svg';

/** Apna Vahaan logo (truck and name). `inverse`: white name and cab, for navy backgrounds. */
export function Logo({ inverse }: { inverse?: boolean }) {
  return (
    <div className="relative">
      <Image
        src={inverse ? onDark : onLight}
        alt="Apna Vahaan"
        unoptimized
        priority
        className="h-auto w-[184px]"
      />
      <span className={`mt-2 block text-[10px] font-semibold uppercase tracking-[0.18em] ${inverse ? 'text-white/50' : 'text-muted'}`}>
        Admin console
      </span>
    </div>
  );
}
