// Hero art registry. A trip's `heroArt` key picks the art; unknown keys get the generic one.

function KashiHero() {
  return (
    <svg viewBox="0 0 230 155" aria-hidden="true">
      <circle cx="142" cy="77" r="59" fill="#f39b54" />
      <path fill="#b45239" d="M42 125v-14h26V85h15v-9h14v24h10V66l10-24 10 24v29h13V79h23v46" />
      <path fill="#562845" d="M10 131h26v-6h16v-6h34V98h22v10h22V83h14Q147 61 162 39Q177 61 180 83h10V55h15V37h25v99H10" />
      <path stroke="#592940" strokeWidth="2" fill="#ffcf81" d="M162 45V15l19 5-19 5" />
      <path fill="#271936" d="M68 134v-5h24v-6h22v-7h26V91h50V74h40v61z" />
      <path stroke="#feae65" d="M27 136H230M61 142h61m14 0h49m-95 6h42m23 0h62M105 73l5 3 6-5M74 49l6 3 6-5" />
      <path fill="#21172d" d="M24 126q24 6 48 0l-8 8H32z" />
    </svg>
  );
}

function GenericHero() {
  return (
    <svg viewBox="0 0 230 155" aria-hidden="true">
      <circle cx="150" cy="80" r="55" fill="#f39b54" />
      <path fill="#562845" d="M0 135 60 80l40 30 50-55 80 70v20H0z" />
      <path fill="#271936" d="M0 155v-15l70-35 60 25 50-20 50 25v20z" />
      <path stroke="#feae65" d="M20 146h70m20 0h80" />
    </svg>
  );
}

const heroes: Record<string, () => React.JSX.Element> = { kashi: KashiHero };

export function Hero({ art }: { art: string }) {
  const Art = heroes[art] ?? GenericHero;
  return <Art />;
}
