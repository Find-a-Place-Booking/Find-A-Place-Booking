-- Refresh the Horsehead Toys for Tots campaign to match the organizer's updated flyer.
-- Deadline to enter: December 23, 2026 (end of day Central Time).
-- Drawing date: December 24, 2026.
update public.horsehead_christmas_campaign
set ends_at = '2026-12-24T06:00:00Z',
    drawing_date = '2026-12-24',
    deadline_approved = true,
    updated_at = now()
where slug = 'horsehead-toys-for-tots';
