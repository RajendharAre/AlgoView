import { lazy, Suspense } from 'react'
import { Link, useParams } from 'react-router-dom'
import Loader from '../../../components/Common/Loader'

// Each visualizer loads on demand; keys are the ids used in
// /dsa/visualization/:algorithmId.
const algorithmComponents = {
  bubbleSort: lazy(() => import('./Sorting/BubbleSort')),
  selectionSort: lazy(() => import('./Sorting/SelectionSort')),
  mergeSort: lazy(() => import('./Sorting/MergeSort')),
  insertionSort: lazy(() => import('./Sorting/InsertionSort')),
  quickSort: lazy(() => import('./Sorting/QuickSort')),
  heapSort: lazy(() => import('./Sorting/HeapSort')),
  bucketSort: lazy(() => import('./Sorting/BucketSort')),
  linearSearch: lazy(() => import('./Searching/LinearSearch')),
  binarySearch: lazy(() => import('./Searching/BinarySearch')),
  aStar: lazy(() => import('./Searching/AStar')),
  bfs: lazy(() => import('./Graph/BFS')),
  dfs: lazy(() => import('./Graph/DFS')),
  dijkstra: lazy(() => import('./Graph/Dijkstra')),
  bellmanFord: lazy(() => import('./Graph/BellmanFord')),
  floydWarshall: lazy(() => import('./Graph/FloydWarshall')),
  kruskal: lazy(() => import('./Graph/Kruskal')),
  prim: lazy(() => import('./Graph/Prim')),
  topologicalSort: lazy(() => import('./Graph/TopologicalSort')),
  kosaraju: lazy(() => import('./Graph/Kosaraju')),
  graphColoring: lazy(() => import('./Graph/GraphColoring')),
  pagerank: lazy(() => import('./Graph/PageRank')),
  climbingStairs: lazy(() => import('./DP/ClimbingStairs')),
  fibonacci: lazy(() => import('./DP/Fibonacci')),
  tsp: lazy(() => import('./Graph/TSP')),
}

const AlgorithmVisualization = () => {
  const { algorithmId } = useParams()
  const VisualizationComponent = Object.hasOwn(algorithmComponents, algorithmId)
    ? algorithmComponents[algorithmId]
    : null

  if (!VisualizationComponent) {
    return (
      <div className="min-h-[60vh] w-full flex items-center justify-center bg-gray-50 p-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Algorithm Not Found</h1>
          <p className="text-gray-600">The requested algorithm visualization is not available.</p>
          <Link
            to="/dsa/algorithms"
            className="mt-4 inline-block text-blue-600 font-medium hover:underline"
          >
            Browse all algorithms
          </Link>
        </div>
      </div>
    )
  }

  return (
    <Suspense fallback={<Loader />}>
      <VisualizationComponent />
    </Suspense>
  )
}

export default AlgorithmVisualization
