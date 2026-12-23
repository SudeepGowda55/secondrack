-- Every deployment keeps its own public address, and none can be taken down. Two early ones count visitors wrongly.
-- They all reserve through reserve_call, so under a new name only current code can reach the model.
-- Rolling back to an earlier deployment therefore needs this name changed back.
alter function public.reserve_call(text, integer, integer, integer, integer) rename to reserve_check;

-- Answers are now kept by notice and label alone, so the volunteer's description is no longer stored.
alter table public.checks alter column says drop not null;
