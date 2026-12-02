import { Boxes, ChevronDown, Info, Plus } from 'lucide-react';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useProjectDetailContext } from '../context';

import { connectionsApi } from '@/api/connections';
import CustomObjectModal from '@/components/fieldmapping/CustomObjectModal';
import { PlatformIcon } from '@/components/platform';
import EmptyState from '@/components/shared/EmptyState';
import { PlanFeatureGate } from '@/components/shared/PlanGate';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { supportsCustomObjects } from '@/lib/platformCapabilities';
import {
  useObjectsByPlatformQuery,
  type ObjectItem,
} from '@/queries/useConnections';
import { useEntitlements } from '@/queries/useEntitlements';
import type { Connection, DiscoveryProperty } from '@/types';
import { useQuery } from '@tanstack/react-query';

const FIELD_TYPE_TONE: Record<string, string> = {
  string: 'bg-success/10 text-success',
  number: 'bg-info/10 text-info',
  boolean: 'bg-paused/10 text-paused',
};

function PropertyRow({ prop }: { prop: DiscoveryProperty }) {
  const tone = FIELD_TYPE_TONE[prop.type] ?? 'bg-warning/10 text-warning';
  return (
    <div className="flex items-center gap-3 border-b px-3 py-2 last:border-b-0">
      <span className="min-w-0 flex-1 truncate font-mono text-xs">
        {prop.name}
      </span>
      <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
        {prop.label}
      </span>
      <Badge className={cn('font-mono text-[10px]', tone)}>{prop.type}</Badge>
      {prop.required && (
        <span className="text-destructive text-[10px] font-medium">
          required
        </span>
      )}
    </div>
  );
}

function ObjectProperties({
  projectId,
  platformId,
  objectId,
}: {
  projectId: string;
  platformId: string;
  objectId: string;
}) {
  const { data: properties, isLoading } = useQuery({
    queryKey: ['discovery', 'properties', projectId, platformId, objectId],
    queryFn: () => connectionsApi.getProperties(projectId, platformId, objectId),
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading) {
    return (
      <div className="space-y-2 p-3">
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-3/4" />
      </div>
    );
  }

  if (!properties?.length) {
    return (
      <p className="text-muted-foreground px-3 py-4 text-center text-xs">
        No properties found for this object.
      </p>
    );
  }

  return (
    <div className="bg-muted/30 border-t">
      <div className="flex items-center gap-3 border-b px-3 py-1.5">
        <span className="flex-1 text-[10px] font-semibold uppercase tracking-wider">
          Key
        </span>
        <span className="text-muted-foreground flex-1 text-[10px] font-semibold uppercase tracking-wider">
          Label
        </span>
        <span className="text-muted-foreground w-16 text-[10px] font-semibold uppercase tracking-wider">
          Type
        </span>
        <span className="w-12" />
      </div>
      {properties.map((prop) => (
        <PropertyRow key={prop.name} prop={prop} />
      ))}
    </div>
  );
}

function CustomObjectRow({
  obj,
  projectId,
  platformId,
}: {
  obj: ObjectItem;
  projectId: string;
  platformId: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="hover:bg-muted/50 flex w-full items-center gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0"
        >
          <Boxes className="text-muted-foreground size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="text-sm font-medium">{obj.label}</span>
            <span className="text-muted-foreground ml-2 font-mono text-xs">
              {obj.id}
            </span>
          </span>
          <ChevronDown
            className={cn(
              'text-muted-foreground size-4 shrink-0 transition-transform',
              open && 'rotate-180',
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ObjectProperties
          projectId={projectId}
          platformId={platformId}
          objectId={obj.id}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

function PlatformCustomObjectsPanel({
  projectId,
  platformId,
  platformLabel,
  connection,
}: {
  projectId: string;
  platformId: string;
  platformLabel: string;
  connection: Connection;
}) {
  const [showModal, setShowModal] = useState(false);
  const queryClient = useQueryClient();

  const { data: objectsByPlatform, isLoading } = useObjectsByPlatformQuery(
    projectId,
    [platformId],
  );

  const allObjects = objectsByPlatform?.[platformId] ?? [];
  const customObjects = allObjects.filter((o) => o.isCustom);

  const handleObjectCreated = () => {
    queryClient.invalidateQueries({
      queryKey: ['connections', 'objectsByPlatform', projectId],
    });
  };

  return (
    <Card className="overflow-hidden border">
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <PlatformIcon platformId={platformId} size={18} />
          {platformLabel} Custom Objects
        </CardTitle>
        <Button size="sm" onClick={() => setShowModal(true)}>
          <Plus />
          Add Object
        </Button>
      </CardHeader>

      <CardContent className="p-0">
        {isLoading ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : customObjects.length === 0 ? (
          <div className="px-4 pb-4">
            <EmptyState
              icon={Boxes}
              title="No custom objects yet"
              description="Custom objects you create will appear here with their property schemas."
            />
          </div>
        ) : (
          <div>
            {customObjects.map((obj) => (
              <CustomObjectRow
                key={obj.id}
                obj={obj}
                projectId={projectId}
                platformId={platformId}
              />
            ))}
          </div>
        )}
      </CardContent>

      {showModal && (
        <CustomObjectModal
          side={platformLabel}
          platformId={platformId}
          projectId={projectId}
          connection={connection}
          onAdd={handleObjectCreated}
          onClose={() => setShowModal(false)}
        />
      )}
    </Card>
  );
}

export default function ObjectsPropertiesTab() {
  const { projectId, connections } = useProjectDetailContext();
  const { customObjects: planAllowsCustomObjects } = useEntitlements();

  const platformConnections = connections.filter((c) =>
    supportsCustomObjects(c.platformId),
  );

  return (
    <PlanFeatureGate
      allowed={planAllowsCustomObjects}
      title="Custom objects aren't on your plan"
      description="Custom objects let you define and sync your own object schemas. Upgrade to create and manage them."
    >
      <div className="space-y-4">
        <Alert className="border-info/20 bg-info/5 text-info">
          <Info className="size-4" />
          <AlertTitle className="text-foreground text-xs font-semibold">
            Custom objects & properties
          </AlertTitle>
          <AlertDescription className="text-muted-foreground text-xs">
            Create custom object schemas on supported platforms like HubSpot.
            Once created, objects appear in the sync job object picker and their
            properties are available for field mapping.
          </AlertDescription>
        </Alert>

        {platformConnections.length === 0 ? (
          <EmptyState
            icon={Boxes}
            title="No supported platform connected"
            description="Custom objects require a connected platform that supports them (e.g. HubSpot). Connect a supported platform to get started."
          />
        ) : (
          platformConnections.map((conn) => (
            <PlatformCustomObjectsPanel
              key={conn.id}
              projectId={projectId}
              platformId={conn.platformId}
              platformLabel={
                conn.accountName ?? conn.platformId.charAt(0).toUpperCase() + conn.platformId.slice(1)
              }
              connection={conn}
            />
          ))
        )}
      </div>
    </PlanFeatureGate>
  );
}
