import { ForbiddenError } from '../errors/domain-error';
import { Workflow } from './workflow.entity';

const baseProps = {
  tenantId: 'tenant-a',
  name: 'Audit notifications',
  n8nWorkflowId: 'wf_abc123',
  webhookUrl: 'https://n8n.example.com/webhook/abc123',
  eventType: 'user.registered',
};

describe('Workflow', () => {
  it('applies defaults on create', () => {
    const workflow = Workflow.create({ ...baseProps });

    expect(workflow.isActive).toBe(true);
    expect(workflow.version).toBe(0);
    expect(workflow.createdAt).toBeInstanceOf(Date);
    expect(workflow.updatedAt).toBeInstanceOf(Date);
    expect(workflow.id).toEqual(expect.any(String));
  });

  it('activates an inactive workflow and advances updatedAt', () => {
    const past = new Date('2026-01-01T00:00:00.000Z');
    const workflow = Workflow.create({
      ...baseProps,
      isActive: false,
      updatedAt: past,
    });

    workflow.activate();

    expect(workflow.isActive).toBe(true);
    expect(workflow.updatedAt.getTime()).toBeGreaterThan(past.getTime());
  });

  it('is a no-op when activating an already active workflow', () => {
    const past = new Date('2026-01-01T00:00:00.000Z');
    const workflow = Workflow.create({
      ...baseProps,
      isActive: true,
      updatedAt: past,
    });

    workflow.activate();

    expect(workflow.isActive).toBe(true);
    expect(workflow.updatedAt).toBe(past);
  });

  it('deactivates an active workflow and advances updatedAt', () => {
    const past = new Date('2026-01-01T00:00:00.000Z');
    const workflow = Workflow.create({
      ...baseProps,
      isActive: true,
      updatedAt: past,
    });

    workflow.deactivate();

    expect(workflow.isActive).toBe(false);
    expect(workflow.updatedAt.getTime()).toBeGreaterThan(past.getTime());
  });

  it('toggles the active status in both directions', () => {
    const workflow = Workflow.create({ ...baseProps, isActive: true });

    workflow.toggle();
    expect(workflow.isActive).toBe(false);

    workflow.toggle();
    expect(workflow.isActive).toBe(true);
  });

  it('asserts triggerable when active', () => {
    const workflow = Workflow.create({ ...baseProps, isActive: true });

    expect(() => workflow.assertTriggerable()).not.toThrow();
  });

  it('throws ForbiddenError when triggering an inactive workflow', () => {
    const workflow = Workflow.create({ ...baseProps, isActive: false });

    expect(() => workflow.assertTriggerable()).toThrow(ForbiddenError);
    expect(() => workflow.assertTriggerable()).toThrow('Workflow is inactive');
  });

  it('has no domain events to pull', () => {
    const workflow = Workflow.create({ ...baseProps });

    expect(workflow.pullDomainEvents()).toEqual([]);
  });

  it('deactivates an already inactive workflow as a no-op and does not advance updatedAt', () => {
    const past = new Date('2026-01-01T00:00:00.000Z');
    const workflow = Workflow.create({
      ...baseProps,
      isActive: false,
      updatedAt: past,
    });

    workflow.deactivate();

    expect(workflow.isActive).toBe(false);
    expect(workflow.updatedAt).toBe(past);
  });

  it('records no domain events even after mutations', () => {
    const workflow = Workflow.create({ ...baseProps });
    workflow.toggle();
    workflow.toggle();
    workflow.activate();
    workflow.deactivate();

    expect(workflow.pullDomainEvents()).toEqual([]);
  });

  it('accepts explicit id and preserves provided values', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const createdAt = new Date('2026-01-01T10:00:00.000Z');
    const updatedAt = new Date('2026-01-02T10:00:00.000Z');

    const workflow = Workflow.create({
      ...baseProps,
      id,
      createdAt,
      updatedAt,
      version: 0,
      isActive: false,
    });

    expect(workflow.id).toBe(id);
    expect(workflow.createdAt).toBe(createdAt);
    expect(workflow.updatedAt).toBe(updatedAt);
    expect(workflow.version).toBe(0);
    expect(workflow.isActive).toBe(false);
  });
});
