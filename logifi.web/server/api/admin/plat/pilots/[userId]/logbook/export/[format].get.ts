import { defineEventHandler, getRouterParam } from 'h3'
import { handleLogbookExportGet } from '../../../../../../../utils/logbookExportHandler'

export default defineEventHandler((event) => {
  const userId = getRouterParam(event, 'userId')
  return handleLogbookExportGet(event, { targetUserId: userId, requireAdmin: false })
})