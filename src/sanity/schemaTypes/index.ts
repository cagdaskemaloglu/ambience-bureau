import { productSchema } from './product'
import { postSchema } from './post'
import { lampPartSchema } from './lampPart'
import { collectionSchema } from './collection'
import { materialSchema } from './material'
import { dropSchema } from './drop'
import { lampModelSchema } from './lampModel'
import { lampModuleSchema } from './lampModule'

export const schemaTypes = [
  productSchema,
  postSchema,
  lampPartSchema,
  collectionSchema,
  materialSchema,
  dropSchema,
  lampModelSchema,
  lampModuleSchema,
]