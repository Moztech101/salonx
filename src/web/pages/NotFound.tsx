import { Message } from '../components/Cards';
import { useTitle } from '../hooks';
import { Link } from '../nav';

export function NotFound({ title = 'We could not find that page', text = 'The address may be wrong, or the listing may have been removed.' }: { title?: string; text?: string }) {
  useTitle('Not found | SaloneX');
  return (
    <div className="wrap">
      <Message title={title}>
        <p>{text}</p>
        <p><Link to="/" className="btn">Back to home</Link></p>
      </Message>
    </div>
  );
}
