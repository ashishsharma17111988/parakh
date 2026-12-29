import { test } from "node:test";
import assert from "node:assert/strict";
import { JOB_PAGES, PROFILE_PAGES, JOB_SITES } from "../../../src/background/job-sites.js";

// The same checks Chrome's UrlFilter makes, for the fields the list uses.
function matches(url, pages = JOB_PAGES) {
  const { protocol, hostname, pathname, search } = new URL(url);
  return pages.some(
    (f) =>
      f.schemes.includes(protocol.slice(0, -1)) &&
      `.${hostname}`.endsWith(f.hostSuffix.startsWith(".") ? f.hostSuffix : `.${f.hostSuffix}`) &&
      pathname.startsWith(f.pathPrefix ?? "") &&
      pathname.includes(f.pathContains ?? "") &&
      search.includes(f.queryContains ?? ""),
  );
}

test("job postings light the icon", () => {
  for (const url of [
    "https://www.linkedin.com/jobs/view/123",
    "https://www.naukri.com/job-listings-backend-engineer-acme-123",
    "https://in.indeed.com/viewjob?jk=1",
    "https://boards.greenhouse.io/acme/jobs/1",
    "https://jobs.lever.co/acme/1",
  ])
    assert.ok(matches(url), url);
});

test("other pages stay quiet", () => {
  for (const url of [
    "https://www.linkedin.com/feed/",
    "https://www.linkedin.com/in/someone",
    "https://mail.google.com/mail/u/0/",
    "https://evil.example/jobs/view/1",
    "http://www.linkedin.com/jobs/view/123",
  ])
    assert.ok(!matches(url), url);
});

test("LinkedIn profiles light the icon, other LinkedIn pages do not", () => {
  assert.equal(matches("https://www.linkedin.com/in/asha-rao/", PROFILE_PAGES), true);
  assert.equal(matches("https://www.linkedin.com/feed/", PROFILE_PAGES), false);
});

test("lists the job sites, where closing Parakh is for one page only", () => {
  const closesOnePage = (hostname) => JOB_SITES.some((site) => `.${hostname}`.endsWith(site));
  for (const host of ["www.linkedin.com", "in.linkedin.com", "www.naukri.com", "acme.myworkdayjobs.com"])
    assert.ok(closesOnePage(host), host);
  for (const host of ["www.youtube.com", "www.netflix.com", "notlinkedin.com"]) assert.ok(!closesOnePage(host), host);
});
