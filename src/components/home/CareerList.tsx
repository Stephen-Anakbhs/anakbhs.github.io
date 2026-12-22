import type { CareerEntry } from "../../content/site";
import { retryOnce } from "../../lib/retryImage";
import { GlassSurface } from "../ui/GlassSurface";

export function CareerList({ items }: { items: CareerEntry[] }) {
  return (
    <div className="career-list">
      {items.map((item) => (
        <article className="career-entry" key={item.institution} data-track-item={`career:${item.institution}:${item.role}`}>
          <GlassSurface material="logo" className="career-logo-glass">
          <a className="career-logo" href={item.groupHref || item.href} target="_blank" rel="noopener noreferrer" aria-label={item.group || item.institution}>
            <img src={item.logoSources?.src ?? item.logo} srcSet={item.logoSources?.srcSet} alt={`${item.institution} logo`} loading="lazy" decoding="async" onError={retryOnce} />
          </a>
          </GlassSurface>
          <div className="career-copy">
            <div className="career-heading">
              <h3><a href={item.href} target="_blank" rel="noopener noreferrer">{item.institution}</a></h3>
              <span className="career-date">{typeof item.period === "string" ? item.period
                : item.period.map((period) => <span key={period}>{period}</span>)}</span>
            </div>
            <p className="career-role">{item.role}</p>
            <p className="career-group">{item.groupHref
              ? <a href={item.groupHref} target="_blank" rel="noopener noreferrer">{item.group}</a>
              : item.group}</p>
            {item.mentors && <p className="career-mentors">PI: {item.mentors.map((mentor, index) => (
              <span key={mentor.name}>{index > 0 && " and "}{mentor.href
                ? <a href={mentor.href} target="_blank" rel="noopener noreferrer">{mentor.name}</a>
                : mentor.name}</span>
            ))}</p>}
            {item.facts && <p className="career-facts">{item.facts.map((fact, index) => (
              <span key={fact.value}>{index > 0 && <span className="career-facts-dot" aria-hidden="true"> · </span>}
                {fact.label && <>{fact.label} </>}<strong>{fact.value}</strong>{fact.note && <> {fact.note}</>}</span>
            ))}</p>}
            {item.description && <p className="career-description">{item.description}</p>}
          </div>
        </article>
      ))}
    </div>
  );
}
