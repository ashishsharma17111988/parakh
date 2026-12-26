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
