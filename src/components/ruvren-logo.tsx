export function RuvrenLogo({
  className = "w-7 h-7",
  id = "ruvren-logo",
}: {
  className?: string;
  id?: string;
}) {
  const gradientId = `${id}-gradient`;
  return (
    <svg
      className={className}
      viewBox="0 0 512 512"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Ruvren Logo"
    >
      <defs>
        <linearGradient id={gradientId} x1="0%" x2="100%" y1="0%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="35%" stopColor="#2563eb" />
          <stop offset="70%" stopColor="#0066ff" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      <g transform="translate(-23.4 -23.36) scale(.92)">
        <path
          d="M110 158 109 170 213 223 231 222 305 182 395 222 400 263 390 276 256 341 255 408 320 454 413 541 494 547 509 540 508 463 411 388 511 319 507 160 309 58Z"
          fill={`url(#${gradientId})`}
        />
        <path
          d="M102 204 95 213 97 490 173 540 201 549 215 526 213 263 200 250Z"
          fill={`url(#${gradientId})`}
        />
      </g>
    </svg>
  );
}
