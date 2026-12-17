/** SkyWest Airlines ICAO code used for Autofi routing. */
export const SKYWEST_AIRLINE_CODE = 'SKW' as const

/**
 * Stable import_source for SkedPlus+ CSV rows. Unique with fcv_flight_id per user.
 */
export const SKYWEST_SKEDPLUS_IMPORT_SOURCE = 'skywest_skedplus' as const

export const SKYWEST_ONLINE_LOGIN_URL =
  'https://www.skywestonline.com/OO/Account/Login' as const

/** Entry point pilots use after login; exact path may redirect inside SWOL. */
export const SKYWEST_SKEDPLUS_HOME_URL =
  'https://www.skywestonline.com/OO/SkedPlusPlus/' as const