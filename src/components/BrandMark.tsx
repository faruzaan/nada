import { APP_VERSION } from '../../shared/version';

export function BrandMark({ large = false }: { large?: boolean }) {
  return (
    <span className={`brand-mark${large ? ' brand-mark--large' : ''}`} aria-hidden="true">
      <img src={`/nada-mark.svg?v=${APP_VERSION}`} alt="" />
    </span>
  );
}
