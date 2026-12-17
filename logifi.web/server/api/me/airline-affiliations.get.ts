import { defineEventHandler, createError } from 'h3'
import { getUserIdFromEvent, getSupabaseClient } from '../../utils/supabase'
import { mapFlicaIntegrationsToAffiliations } from '../../utils/flicaAffiliations'
import { mapSkywestIntegrationToAffiliation } from '../../utils/skywestAffiliations'

/**
 * List airline Autofi integrations (FLICA + SkyWest) for the authenticated user.
 */
export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const supabase = getSupabaseClient(event)
  const { data, error } = await supabase
    .from('flica_integrations')
    .select('airline_code, portal_host, username, last_ok_at, last_error, updated_at')
    .eq('user_id', userId)
    .order('airline_code', { ascending: true })

  if (error) {
    console.error('flica_integrations list failed:', error)
    throw createError({ statusCode: 500, statusMessage: 'Failed to load affiliations' })
  }

  const flica = mapFlicaIntegrationsToAffiliations(data ?? [])

  const { data: skywestRow, error: skywestErr } = await supabase
    .from('skywest_integrations')
    .select('connected_at, last_ok_at, last_error')
    .eq('user_id', userId)
    .maybeSingle()

  if (skywestErr) {
    console.error('skywest_integrations list failed:', skywestErr)
    throw createError({ statusCode: 500, statusMessage: 'Failed to load affiliations' })
  }

  const skywest = skywestRow ? [mapSkywestIntegrationToAffiliation(skywestRow)] : []

  return { affiliations: [...skywest, ...flica] }
})
