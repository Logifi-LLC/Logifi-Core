import { defineEventHandler } from 'h3'
import { handleLogbookExportGet } from '../../../utils/logbookExportHandler'

export default defineEventHandler((event) => handleLogbookExportGet(event, {}))