import { AlertCircle, Lock, Mail } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { RadioGroup, RadioGroupItem } from '../ui/radio-group';
import GranularCapabilitiesEditor from './GranularCapabilitiesEditor';

import type { ProjectAccessGrant } from '@/api/invitations';
import FormDialog from '@/components/form/FormDialog';
import ProjectMultiSelect from '@/components/shared/ProjectMultiSelect';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { GRANULAR_CAPABILITY_GROUPS, roleLabel } from '@/lib/permissions';
import { useSynkazoAuth } from '@/lib/synkazoAuth';
import { useCreateInvitationMutation } from '@/queries/useInvitations';
import { useProjectsQuery } from '@/queries/useProjects';
import type { Permission, UserRole } from '@/types';

interface InviteMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const DEFAULT_INVITE_PERMISSIONS: Permission[] = [
  'project.view',
  'job.view',
  'job.run',
];

export default function InviteMemberDialog({
  open,
  onOpenChange,
}: InviteMemberDialogProps) {
  const { currentUser } = useSynkazoAuth();
  const createMutation = useCreateInvitationMutation();
  const projectsQuery = useProjectsQuery();
  const projects = projectsQuery.data ?? [];

  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState({ email: '', role: 'editor', message: '' });
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [selectedPerms, setSelectedPerms] = useState<Permission[]>(
    DEFAULT_INVITE_PERMISSIONS,
  );
  const [formError, setFormError] = useState('');

  const roleOptions =
    currentUser?.role === 'super_admin' ? ['org_admin', 'editor'] : ['editor'];
  const isEditorInvite = form.role === 'editor';

  const reset = () => {
    setStep(1);
    setForm({ email: '', role: 'editor', message: '' });
    setSelectedProjectIds([]);
    setSelectedPerms(DEFAULT_INVITE_PERMISSIONS);
    setFormError('');
  };

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (!next) reset();
  };

  const handleSelectProjects = (ids: string[]) => {
    setSelectedProjectIds(ids);
  };

  const togglePerm = (perm: Permission) =>
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );

  const validateStep1 = () => {
    if (!form.email || !form.role) return 'Email and role are required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
      return 'Enter a valid email address.';
    return '';
  };

  const handleNext = () => {
    const err = validateStep1();
    if (err) {
      setFormError(err);
      return;
    }
    setFormError('');
    setStep(2);
  };

  const buildProjectAccess = (): ProjectAccessGrant[] =>
    selectedProjectIds.map((projectId) => ({
      projectId,
      permissions: ['read', 'write'],
    }));

  const handleSend = async () => {
    setFormError('');
    const err = validateStep1();
    if (err) {
      setFormError(err);
      return;
    }
    try {
      await createMutation.mutateAsync({
        email: form.email.trim().toLowerCase(),
        role: form.role,
        message: form.message || undefined,
        projectAccess: isEditorInvite ? buildProjectAccess() : undefined,
        permissions: isEditorInvite ? selectedPerms : undefined,
      });
      toast.success(`Invitation sent to ${form.email}`);
      handleOpenChange(false);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setFormError(e.response?.data?.message ?? 'Failed to send invitation');
    }
  };

  const showStep2 = isEditorInvite && step === 2;

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={showStep2 ? 'Project Permissions' : 'Send Invitation'}
      size={showStep2 ? '2xl' : 'sm'}
      currentStep={isEditorInvite ? step : undefined}
      totalSteps={isEditorInvite ? 2 : undefined}
      stepLabels={isEditorInvite ? ['Invite', 'Permissions'] : undefined}
      footer={(requestClose) => (
        <>
          {showStep2 ? (
            <Button variant="outline" onClick={() => setStep(1)}>
              Back
            </Button>
          ) : (
            <Button variant="outline" onClick={requestClose}>
              Cancel
            </Button>
          )}
          {isEditorInvite && step === 1 ? (
            <Button onClick={handleNext}>Next</Button>
          ) : (
            <Button onClick={handleSend} loading={createMutation.isPending}>
              {!createMutation.isPending && <Mail />}
              Send Invitation
            </Button>
          )}
        </>
      )}
    >
      {formError && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      {!showStep2 ? (
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="invite-email" required>
              Email Address
            </FieldLabel>
            <Input
              id="invite-email"
              type="email"
              value={form.email}
              onChange={(e) =>
                setForm((f) => ({ ...f, email: e.target.value }))
              }
              placeholder="colleague@company.com"
            />
          </Field>

          <Field>
            <FieldLabel required>Role</FieldLabel>

            <RadioGroup
              value={form.role}
              onValueChange={(role) =>
                setForm((f) => ({ ...f, role: role as UserRole }))
              }
              className="flex gap-3"
            >
              {roleOptions.map((r) => (
                <FieldLabel key={r} htmlFor={`role-${r}`} className="flex-1">
                  <Field orientation="horizontal">
                    <FieldContent>
                      <p className="text-sm">{roleLabel(r as UserRole)}</p>

                      <FieldDescription>
                        {r === 'org_admin'
                          ? 'Full org access'
                          : 'Limited project access'}
                      </FieldDescription>
                    </FieldContent>

                    <RadioGroupItem value={r} id={`role-${r}`} />
                  </Field>
                </FieldLabel>
              ))}
            </RadioGroup>
          </Field>

          {isEditorInvite && (
            <Field>
              <FieldLabel>Projects</FieldLabel>
              <ProjectMultiSelect
                value={selectedProjectIds}
                onChange={handleSelectProjects}
                allowSelectAll
              />
            </Field>
          )}

          <Field>
            <FieldLabel htmlFor="invite-message">
              Personal Message (optional)
            </FieldLabel>
            <Textarea
              id="invite-message"
              value={form.message}
              onChange={(e) =>
                setForm((f) => ({ ...f, message: e.target.value }))
              }
              rows={3}
              placeholder="Looking forward to working with you…"
            />
          </Field>
        </FieldGroup>
      ) : (
        <div className="space-y-4">
          <p className="text-muted-foreground text-sm">
            Choose what {form.email} can do across the assigned projects.
          </p>

          {selectedProjectIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground mr-1">
                Projects:
              </span>
              {selectedProjectIds.map((projectId) => {
                const project = projects.find((p) => p.id === projectId);
                return (
                  <Badge key={projectId} variant="secondary">
                    {project?.name ?? projectId}
                  </Badge>
                );
              })}
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <Lock className="size-3.5" />
                Granular Capabilities
              </span>
              <span className="text-xs text-muted-foreground">
                {selectedPerms.length} assigned
              </span>
            </div>

            <GranularCapabilitiesEditor
              selected={selectedPerms}
              onToggle={togglePerm}
              groups={GRANULAR_CAPABILITY_GROUPS}
              columns={3}
              showRawKeys={false}
              idPrefix="invite-perm"
            />
          </div>
        </div>
      )}
    </FormDialog>
  );
}
