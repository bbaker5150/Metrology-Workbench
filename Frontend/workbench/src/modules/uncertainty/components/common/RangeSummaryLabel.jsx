/** Keep each range/qualifier/specification section together when its pill wraps. */
export default function RangeSummaryLabel({ value }) {
  const sections = String(value || "Not Set").split(" | ");
  return <span className="range-summary-label">{sections.map((section, index) =>
    <span className="range-summary-section" key={`${index}:${section}`}>
      {index > 0 ? <><span aria-hidden="true"> | </span>{section}</> : <>Range: {section}</>}
    </span>)}</span>;
}
