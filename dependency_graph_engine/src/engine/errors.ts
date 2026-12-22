export class GraphError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class NodeNotFoundError extends GraphError {
  constructor(public readonly nodeId: string) {
    super(`Node "${nodeId}" does not exist in the graph.`);
  }
}

export class DuplicateNodeError extends GraphError {
  constructor(public readonly nodeId: string) {
    super(`Node "${nodeId}" already exists in the graph.`);
  }
}

export class SelfDependencyError extends GraphError {
  constructor(public readonly nodeId: string) {
    super(`Node "${nodeId}" cannot depend on itself.`);
  }
}

export class DuplicateEdgeError extends GraphError {
  constructor(
    public readonly sourceId: string,
    public readonly targetId: string,
  ) {
    super(`Dependency "${sourceId} -> ${targetId}" already exists.`);
  }
}

export class CyclicDependencyError extends GraphError {
  constructor(public readonly cyclePath: string[]) {
    super(`Circular dependency detected: ${cyclePath.join(' -> ')}`);
  }
}

