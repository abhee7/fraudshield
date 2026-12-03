import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Compass } from 'lucide-react'
import { Button, Card, EmptyState } from '@/components/ui'

export default function NotFoundPage() {
  const navigate = useNavigate()
  return (
    <Card variant="outline" className="mt-6">
      <EmptyState
        icon={Compass}
        title="Page not found"
        description="The page you are looking for does not exist in FraudShield."
        action={
          <Button variant="secondary" leftIcon={ArrowLeft} onClick={() => navigate('/')}>
            Back to dashboard
          </Button>
        }
      />
    </Card>
  )
}
