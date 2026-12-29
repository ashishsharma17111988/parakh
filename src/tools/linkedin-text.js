// A LinkedIn profile page also carries the person's posts, other people's
// headlines and adverts. None of that is experience, so only the name and headline,
// About, experience, education, certifications and skills are kept, found by
// their headings.

const OWN = ["About", "Experience", "Education", "Licenses & certifications", "Skills", "Top skills"];

const OTHER = [
  "Activity",
  "Featured",
  "Services",
  "Projects",
  "Courses",
  "Honors & awards",
  "Languages",
  "Volunteering",
  "Publications",
  "Patents",
  "Test scores",
  "Organizations",
  "Recommendations",
  "Interests",
  "Causes",
  "Analytics",
  "Resources",
  "Suggested for you",
  "Who your viewers also viewed",
  "Who viewed your profile",
  "Profile language",
  "Public profile & URL",
  "More profiles for you",
  "Explore Premium profiles",
  "People you may know",
  "People also viewed",
  "You might like",
  "Pages for you",
  "Promoted",
];

const HEADINGS = new Map([...OWN.map((name) => [name, true]), ...OTHER.map((name) => [name, false])]);

// Buttons on your own profile, which sit among the lines that are kept.
const CONTROLS = new Set([
  "·",
  "Contact info",
  "Open to",
  "Add section",
  "Enhance profile",
  "Show details",
  "Get started",
]);

// The page ends in links that start with "About", the same word as the person's
// own heading, so everything from there is cut before the headings are read.
function withoutFooter(lines) {
  const end = lines.findIndex((line, at) => line === "About" && lines.slice(at + 1).find(Boolean) === "Accessibility");
  return end < 0 ? lines : lines.slice(0, end);
}

// What comes before the first heading is the name and headline, so it stays.
export function ownSections(text) {
  let keep = true;
  const lines = String(text)
    .split("\n")
    .map((line) => line.trim());
  return withoutFooter(lines)
    .filter((line) => {
      keep = HEADINGS.get(line) ?? keep;
      return keep && !CONTROLS.has(line);
    })
    .join("\n");
}
