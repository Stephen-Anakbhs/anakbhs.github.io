// The page as plain text with links, written into index.html: for visitors without scripts (search engines and
// assistants that read pages without running them among them), and to stand in should the program not run in a
// browser or break in it (rgPlain in index.html). It says what the page says, from the same content/site.ts.
import { site, type CareerEntry, type InlineContent, type Publication, type ShowcaseItem } from "../src/content/site";

type Link = { label: string; href: string };
const text = (value: string) => value.replace(/[&<>"]/g, (mark) => `&#${mark.charCodeAt(0)};`);
const link = ({ label, href }: Link) => `<a href="${text(href)}">${text(label)}</a>`;
const maybe = (name: string, href?: string) => (href ? link({ label: name, href }) : text(name));
const strong = (value: string) => `<strong>${text(value)}</strong>`;
const flow = (parts: InlineContent | string) => (typeof parts === "string" ? [parts] : parts)
  .map((part) => (typeof part === "string" ? text(part) : "href" in part ? link(part) : "strong" in part ? strong(part.strong) : "")).join("");
const row = (items: Link[] = []) => `<span>${items.map(link).join(" ")}</span>`;
const lines = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join("<br />");
const list = (items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

const career = (items: CareerEntry[]) => list(items.filter(({ hidden }) => !hidden).map((item) => lines(
  `<strong>${link({ label: item.institution, href: item.href })}</strong>, ${text([item.period].flat().join("; "))}`,
  `${text(item.role)}, ${maybe(item.group, item.groupHref)}`,
  item.mentors && `PI: ${item.mentors.map(({ name, href }) => maybe(name, href)).join(" and ")}`,
  item.facts && text(item.facts.map(({ label, value, note }) => [label, value, note].filter(Boolean).join(" ")).join(" · ")),
  text(item.description),
)));
const paper = ({ title, authors, venue, year, award, links }: Publication) => lines(strong(title), text(authors.map(({ name }) => name).join(", ")),
  text([venue, year].filter(Boolean).join(", ")) + (award ? `. ${strong(award)}` : ""), links && row(links));
const project = ({ title, summary, body, points, portfolio, href }: ShowcaseItem) => lines(strong(title), text(summary), body && text(body), ...(points ?? []).map(flow),
  row([...(portfolio ? [{ label: "Portfolio", href: portfolio }] : []), ...(href ? [{ label: "Video", href }] : [])]));

export const plainPage = () => [
  `<h1>${text(site.name)}</h1>`,
  ...site.about.map((paragraph) => `<p>${"title" in paragraph && paragraph.title ? `${strong(paragraph.title)} ` : ""}${flow(paragraph.text)}</p>`),
  `<p>${row(site.socials)}</p>`,
  "<h2>News</h2>", list(site.news.map((item) => `${text(item.date)}: ${flow(item.text)}${item.href.startsWith("#") ? "" : ` ${link(item)}`}`)),
  "<h2>Publications</h2>", list((site.publications as Publication[]).map(paper)),
  "<h2>Projects</h2>", list((site.showcase as ShowcaseItem[]).map(project)), `<p>${link({ label: "Design portfolio", href: "https://portfolio.renjun.one/" })}</p>`,
  "<h2>Experience</h2>", career(site.experience),
  "<h2>Education</h2>", career(site.education),
  "<h2>Honors &#38; Awards</h2>", list(site.awards.map((award) => `${text(award.date)}: ${text(award.lead)} ${strong(award.title)} ${text(award.detail)}`)),
  "<h2>Membership</h2>", list(site.memberships.map((item) => lines(`${strong(item.title)}, ${text(item.period)}`, text(item.subtitle), text(item.body), row(item.links)))),
].join("\n");
