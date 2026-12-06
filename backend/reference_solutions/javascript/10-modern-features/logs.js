// Parsing log lines.

const LOG_LINE = /^(?<time>\S+) (?<level>DEBUG|INFO|WARN|ERROR) \[(?<service>[\w-]+)\] (?<message>.+)$/;

export function parseLogLine(line) {
  const match = LOG_LINE.exec(line);
  return match ? { ...match.groups } : null;
}
