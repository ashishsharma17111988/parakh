// A LinkedIn profile page also carries the person's posts, other people's
// headlines and adverts. None of that is experience, so only the profile's own
// sections are kept, found by their headings.

const OWN = [
  "About",
  "Experience",
  "Education",
  "Licenses & certifications",
  "Skills",
  "Top skills",
  "Projects",
  "Courses",
  "Honors & awards",
  "Languages",
  "Volunteering",
  "Publications",
  "Patents",
  "Test scores",
  "Organizations",
];

const OTHER = [
  "Activity",
  "Featured",
  "Services",
  "Recommendations",
  "Interests",
  "Causes",
  "Analytics",
  "Resources",
  "Suggested for you",
  "More profiles for you",
  "Explore Premium profiles",
  "People you may know",
  "People also viewed",
  "You might like",
  "Pages for you",
];

const HEADINGS = new Map([...OWN.map((name) => [name, true]), ...OTHER.map((name) => [name, false])]);

// What comes before the first heading is the name and headline, so it stays.
export function ownSections(text) {
  let keep = true;
  return String(text)
    .split("\n")
    .filter((line) => {
      keep = HEADINGS.get(line.trim()) ?? keep;
      return keep;
    })
    .join("\n");
}
