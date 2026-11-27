import { EventForm } from '../../components/admin/EventForm';
import { PageHeader } from '../../components/admin/StatusBadge';
import { Card } from '../../components/common/ui';
import * as api from '../../lib/adminApi';
import { useAdminData } from './AdminContext';

export default function EventSettingsPage() {
  const { event, refresh } = useAdminData();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Event settings" description="Name, description, date and gift budget shown to participants." />
      <Card>
        <EventForm
          key={event?.id ?? 'new'}
          initial={event}
          submitLabel={event ? 'Save changes' : 'Create event'}
          onSubmit={async (input) => {
            if (event) await api.updateEvent(event.id, input);
            else await api.createEvent(input);
            await refresh();
          }}
        />
      </Card>
    </div>
  );
}
