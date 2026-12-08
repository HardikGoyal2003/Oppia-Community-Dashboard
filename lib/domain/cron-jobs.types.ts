export type CronJobDefinition = {
  description: string;
  key: string;
  name: string;
  /** Whether the job accepts a `force` option to bypass idempotency. */
  supportsForce?: boolean;
};

export type CronJobRunResult = {
  finishedAt: Date;
  jobKey: string;
  jobName: string;
  startedAt: Date;
  summary: string;
};
