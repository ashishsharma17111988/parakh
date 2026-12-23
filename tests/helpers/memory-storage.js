// An in memory stand in for src/ports/storage.js.
export function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    async get(key) {
      return data[key];
    },
    async set(key, value) {
      data[key] = value;
    },
    async has(key) {
      return key in data;
    },
    async remove(key) {
      delete data[key];
    },
    async update(key, updater) {
      data[key] = await updater(data[key]);
      return data[key];
    },
  };
}

export const sampleProfile = {
  resumeText: "Backend engineer. Built services in Node.js and PostgreSQL. Deployed on AWS with Docker.",
  skills: ["JavaScript", "Node", "SQL"],
  preferences: { locations: ["Bangalore"], workModes: ["hybrid", "remote"], noticePeriodDays: 60 },
};

export const jobText =
  "Senior Backend Engineer at Acme, Bengaluru. We need 5+ years of experience. Strong Node.js and TypeScript required. Experience with Kubernetes is a plus. Hybrid role. Notice period up to 30 days.";
