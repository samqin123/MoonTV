export default function CreditsPage() {
  return (
    <main className='mx-auto max-w-2xl space-y-4 p-6'>
      <h1 className='text-2xl font-semibold'>数据与海报来源</h1>
      <p>
        海报备用数据由{' '}
        <a className='underline' href='https://www.themoviedb.org/'>
          TMDB
        </a>{' '}
        提供。
      </p>
      <p>
        This product uses the TMDB API but is not endorsed or certified by TMDB.
      </p>
      <a className='underline' href='/'>
        返回首页
      </a>
    </main>
  );
}
