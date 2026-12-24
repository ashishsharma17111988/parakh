"""Jobs kept in memory only: they hold a resume, so nothing is written to disk."""


class MemoryJobStore:
    def __init__(self):
        self._jobs = {}

    def save(self, job):
        self._jobs[job["id"]] = job

    def get(self, job_id):
        return self._jobs.get(job_id)

    def delete_finished_before(self, cutoff):
        for job_id in [
            key for key, job in self._jobs.items() if job["finished_at"] is not None and job["finished_at"] < cutoff
        ]:
            del self._jobs[job_id]
