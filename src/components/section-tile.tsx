import {
  EMPTY_CRATE,
  sectionAccessibleName,
  sectionHref,
  type Categorizable,
  type GroupedSection,
  type ResolvedSection,
} from "@/lib/stand-sections";

export function SectionIcon({
  section,
  soldOut,
  className,
}: {
  section: Pick<ResolvedSection, "icons" | "alt">;
  soldOut?: boolean;
  className?: string;
}) {
  const icons = soldOut ? EMPTY_CRATE.icons : section.icons;
  return (
    <picture>
      <source
        type="image/webp"
        srcSet={`${icons.webp[96]} 96w, ${icons.webp[192]} 192w, ${icons.webp[512]} 512w`}
        sizes="(min-width: 768px) 176px, 124px"
      />
      <img
        src={icons.png[192]}
        srcSet={`${icons.png[96]} 96w, ${icons.png[192]} 192w`}
        sizes="(min-width: 768px) 176px, 124px"
        alt=""
        width={192}
        height={192}
        loading="lazy"
        decoding="async"
        className={className}
      />
    </picture>
  );
}

export function SectionTile({
  slug,
  section,
  basePath,
}: {
  slug: string;
  section: GroupedSection<Categorizable>;
  basePath?: string;
}) {
  const name = sectionAccessibleName(section);
  const href = basePath
    ? `${basePath}?section=${encodeURIComponent(section.key)}`
    : sectionHref(slug, section.key);
  return (
    <a
      href={href}
      aria-label={name}
      data-testid={`section-${section.key}`}
      className="stand-tile"
      style={{
        ["--tile-accent" as string]: section.accent,
        ["--tile-tint" as string]: section.tint,
      }}
    >
      <SectionIcon section={section} soldOut={section.soldOut} className="stand-tile-icon" />
      <span className="stand-tile-label">{section.label}</span>
      <span className="stand-tile-meta">
        {section.soldOut
          ? "Sold out"
          : `${section.count} ${section.count === 1 ? "item" : "items"}`}
      </span>
    </a>
  );
}

export function SectionGrid({
  slug,
  sections,
  basePath,
}: {
  slug: string;
  sections: GroupedSection<Categorizable>[];
  basePath?: string;
}) {
  return (
    <ul className="stand-tile-grid" aria-label="Stand sections" data-testid="stand-sections">
      {sections.map((section) => (
        <li key={section.key}>
          <SectionTile slug={slug} section={section} basePath={basePath} />
        </li>
      ))}
    </ul>
  );
}
