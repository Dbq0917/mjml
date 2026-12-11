import { initializeType } from '../types/type'

// Rendering only reads getValue() (value coercion, never validation).
// Cache the coerced value per type + raw value so large campaigns do not
// rebuild the same Type instance and its regexes thousands of times.
const valueCache = new WeakMap()

export default (attributes, allowedAttributes) => {
  const result = {}
  Object.keys(attributes).forEach((attrName) => {
    const val = attributes[attrName]
    const typeConfig = allowedAttributes && allowedAttributes[attrName]
    if (!typeConfig) {
      result[attrName] = val
      return
    }

    const TypeConstructor = initializeType(typeConfig)
    if (!TypeConstructor) {
      result[attrName] = val
      return
    }

    let cacheForType = valueCache.get(TypeConstructor)
    if (!cacheForType) {
      cacheForType = new Map()
      valueCache.set(TypeConstructor, cacheForType)
    }

    let value = cacheForType.get(val)
    if (typeof value === 'undefined') {
      value = new TypeConstructor(val).getValue()
      cacheForType.set(val, value)
    }
    result[attrName] = value
  })
  return result
}
