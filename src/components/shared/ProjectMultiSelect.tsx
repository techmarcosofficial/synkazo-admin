import { ChevronsUpDown, X } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useSynkazoAuth } from '@/lib/synkazoAuth';
import { cn } from '@/lib/utils';
import { useProjectsQuery } from '@/queries/useProjects';

interface ProjectMultiSelectProps {
  value: string[];
  onChange: (projectIds: string[]) => void;
  organisationId?: string;
  allowSelectAll?: boolean;
}

export default function ProjectMultiSelect({
  value,
  onChange,
  organisationId,
  allowSelectAll = false,
}: ProjectMultiSelectProps) {
  const { currentUser } = useSynkazoAuth();
  const projectsQuery = useProjectsQuery();
  // Filter projects by target organisationId if provided (for super_admin acting on a tenant),
  // else fall back to the inviting admin's own organisation.
  const effectiveOrgId = organisationId || currentUser?.organisationId;
  const projects = (projectsQuery.data ?? []).filter(
    (p) => !effectiveOrgId || p.organisationId === effectiveOrgId,
  );
  const [open, setOpen] = useState(false);

  const selected = projects.filter((p) => value.includes(p.id));

  const toggle = (projectId: string) => {
    onChange(
      value.includes(projectId)
        ? value.filter((id) => id !== projectId)
        : [...value, projectId],
    );
  };

  const allSelected =
    projects.length > 0 && projects.every((p) => value.includes(p.id));

  const toggleAll = () => {
    if (allSelected) {
      const visibleIds = new Set(projects.map((p) => p.id));
      onChange(value.filter((id) => !visibleIds.has(id)));
      return;
    }
    const merged = new Set([...value, ...projects.map((p) => p.id)]);
    onChange(Array.from(merged));
  };

  const remove = (projectId: string) =>
    onChange(value.filter((id) => id !== projectId));

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between font-normal"
            loading={projectsQuery.isLoading}
          >
            <span
              className={cn(
                'truncate',
                selected.length === 0 && 'text-muted-foreground',
              )}
            >
              {selected.length > 0
                ? `${selected.length} project${selected.length > 1 ? 's' : ''} selected`
                : 'Select projects…'}
            </span>
            <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) p-0">
          <Command>
            <CommandInput placeholder="Search projects…" />
            <CommandList>
              <CommandEmpty>No projects found.</CommandEmpty>
              <CommandGroup>
                {allowSelectAll && projects.length > 0 && (
                  <CommandItem
                    value="Select all projects"
                    data-checked={allSelected}
                    onSelect={toggleAll}
                    className="font-medium border-b border-border/50 mb-1"
                  >
                    Select all projects
                  </CommandItem>
                )}
                {projects.map((project) => (
                  <CommandItem
                    key={project.id}
                    value={project.name}
                    data-checked={value.includes(project.id)}
                    onSelect={() => toggle(project.id)}
                  >
                    {project.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((project) => (
            <Badge key={project.id} variant="secondary">
              {project.name}
              <Button
                type="button"
                onClick={() => remove(project.id)}
                variant="ghost"
                size="icon-xs"
                className="hover:bg-muted-foreground/20 ml-0.5 size-5"
                aria-label={`Remove ${project.name}`}
              >
                <X className="size-3" />
              </Button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
