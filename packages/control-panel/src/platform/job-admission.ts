export interface ProjectAdmissionJob {
  kind: string;
  projectId: string | null;
  title: string;
  state: string;
}

export interface ProjectAdmissionPort {
  active(): ProjectAdmissionJob[];
  runnerProjectId(): string | null;
}

export function projectAdmissionRefusal(id: string, port: ProjectAdmissionPort): string | null {
  if (port.active().some(job => job.kind === 'update')) return 'wait for the update to finish before changing projects';
  if (port.runnerProjectId() === id) return `${id} is running: stop it first`;
  const busy = port.active().find(job => job.projectId === id);
  return busy ? `${busy.title} is ${busy.state} for this project` : null;
}
