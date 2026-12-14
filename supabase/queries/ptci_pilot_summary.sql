-- Run in the Supabase SQL editor as a project administrator.
-- The public website has insert-only access; these queries stay server-side.

-- Type distribution
select result_code, count(*) as responses
from public.ptci_pilot_responses
group by result_code
order by responses desc, result_code;

-- One row per response, joined to its optional satisfaction row.
-- response_id is the key shared by both tables.
select
  r.id as response_id,
  r.submitted_at,
  r.result_code,
  r.answers,
  r.axis_means,
  coalesce(r.gender, f.gender) as gender,
  coalesce(r.age, f.age) as age,
  coalesce(r.region, f.region) as region,
  f.fit_ratings
from public.ptci_pilot_responses r
left join public.ptci_pilot_feedback f on f.response_id = r.id
order by r.submitted_at desc;

-- Average axis scores (axis order: 탐험, 조합, 식감, 향)
select
  count(*) as responses,
  round(avg(axis_means[1]), 2) as exploration_mean,
  round(avg(axis_means[2]), 2) as combination_mean,
  round(avg(axis_means[3]), 2) as texture_mean,
  round(avg(axis_means[4]), 2) as aroma_mean
from public.ptci_pilot_responses;

-- Average satisfaction by type; suppress groups smaller than five
select
  r.result_code,
  count(*) as feedback_count,
  round(avg(f.fit_ratings[1]), 2) as overall_fit,
  round(avg(f.fit_ratings[2]), 2) as exploration_fit,
  round(avg(f.fit_ratings[3]), 2) as combination_fit,
  round(avg(f.fit_ratings[4]), 2) as texture_fit,
  round(avg(f.fit_ratings[5]), 2) as aroma_fit
from public.ptci_pilot_feedback f
join public.ptci_pilot_responses r on r.id = f.response_id
group by r.result_code
having count(*) >= 5
order by feedback_count desc, r.result_code;

-- Demographic breakdown of test takers, including those who skipped satisfaction.
with basics as (
  select coalesce(r.gender, f.gender) as gender,
         coalesce(r.age, f.age) as age
  from public.ptci_pilot_responses r
  left join public.ptci_pilot_feedback f on f.response_id = r.id
), age_bands as (
  select gender,
  case
    when age < 20 then '10대 이하'
    when age < 30 then '20대'
    when age < 40 then '30대'
    when age < 50 then '40대'
    when age < 60 then '50대'
    else '60대 이상'
  end as age_band
  from basics
  where gender is not null and age is not null
)
select gender, age_band, count(*) as response_count
from age_bands
group by gender, age_band
having count(*) >= 5
order by age_band, gender;
