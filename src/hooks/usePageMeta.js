/**
 * usePageMeta Hook
 * Dynamically update page meta tags (title, description, keywords)
 * Useful for updating SEO for different pages
 */

import { useEffect } from 'react'

/**
 * Accepts either positional arguments or a single options object:
 * usePageMeta('Title', 'Description', 'keywords') or
 * usePageMeta({ title, description, keywords, canonical }).
 */
export const usePageMeta = (titleOrOptions, ...rest) => {
  const options =
    titleOrOptions && typeof titleOrOptions === 'object'
      ? titleOrOptions
      : { title: titleOrOptions, description: rest[0], keywords: rest[1], canonical: rest[2] }
  const { title, description, canonical = null } = options
  const keywords = Array.isArray(options.keywords) ? options.keywords.join(', ') : options.keywords

  useEffect(() => {
    // Update document title
    document.title = title || 'AlgoView – Interactive Algorithm Visualizer'

    // Update or create meta description
    let metaDescription = document.querySelector('meta[name="description"]')
    if (!metaDescription) {
      metaDescription = document.createElement('meta')
      metaDescription.name = 'description'
      document.head.appendChild(metaDescription)
    }
    metaDescription.content =
      description || 'Learn data structures and algorithms visually with AlgoView.'

    // Update or create meta keywords
    let metaKeywords = document.querySelector('meta[name="keywords"]')
    if (!metaKeywords) {
      metaKeywords = document.createElement('meta')
      metaKeywords.name = 'keywords'
      document.head.appendChild(metaKeywords)
    }
    metaKeywords.content = keywords || 'algorithm visualizer, DSA, data structures'

    // Update canonical URL if provided
    if (canonical) {
      let canonicalLink = document.querySelector('link[rel="canonical"]')
      if (!canonicalLink) {
        canonicalLink = document.createElement('link')
        canonicalLink.rel = 'canonical'
        document.head.appendChild(canonicalLink)
      }
      canonicalLink.href = canonical
    }

    // Update Open Graph tags
    let ogTitle = document.querySelector('meta[property="og:title"]')
    if (!ogTitle) {
      ogTitle = document.createElement('meta')
      ogTitle.setAttribute('property', 'og:title')
      document.head.appendChild(ogTitle)
    }
    ogTitle.content = title || 'AlgoView'

    let ogDescription = document.querySelector('meta[property="og:description"]')
    if (!ogDescription) {
      ogDescription = document.createElement('meta')
      ogDescription.setAttribute('property', 'og:description')
      document.head.appendChild(ogDescription)
    }
    ogDescription.content = description || 'Interactive Algorithm Visualizer'

    // Update Twitter tags
    let twitterTitle = document.querySelector('meta[name="twitter:title"]')
    if (!twitterTitle) {
      twitterTitle = document.createElement('meta')
      twitterTitle.name = 'twitter:title'
      document.head.appendChild(twitterTitle)
    }
    twitterTitle.content = title || 'AlgoView'

    let twitterDescription = document.querySelector('meta[name="twitter:description"]')
    if (!twitterDescription) {
      twitterDescription = document.createElement('meta')
      twitterDescription.name = 'twitter:description'
      document.head.appendChild(twitterDescription)
    }
    twitterDescription.content = description || 'Interactive Algorithm Visualizer'
  }, [title, description, keywords, canonical])
}

export default usePageMeta
