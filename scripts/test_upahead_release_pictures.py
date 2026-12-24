"""Release pictures come only from pages that allow large previews."""
import unittest
from time import gmtime
from types import SimpleNamespace
from unittest.mock import patch

import upahead_release_pictures as pictures

NOW = 1798000000000
HT = 'https://www.hindustantimes.com/entertainment/film-1.html'
KTV = 'https://www.keralatv.in/film-ott/'
PICTURE = 'https://www.keralatv.in/media/2026/12/film.jpg'


def page(image, robots='index, max-image-preview:large', status=200, extra=''):
    html = f'<html><head><meta name="robots" content="{robots}"><meta property="og:image" content="{image}">{extra}</head><body>'
    response = SimpleNamespace(status_code=status, headers={'Content-Type': 'text/html'}, iter_content=lambda size: [html.encode()])
    return SimpleNamespace(response=response)


class Response:
    def __init__(self, row):
        self.row = row

    def __enter__(self):
        return self.row.response

    def __exit__(self, *args):
        return False


def story(id, source, url, **extra):
    return dict(id=id, category='movies', source=source, url=url, title=f'Film {id} – OTT Release', publishedAt=NOW, **extra)


class ReleasePictures(unittest.TestCase):
    def setUp(self):
        patcher = patch.object(pictures, 'PAUSE_SECONDS', 0)
        patcher.start()
        self.addCleanup(patcher.stop)

    def read(self, row, url=HT):
        with patch.object(pictures.requests, 'get', return_value=Response(row)) as get:
            found = pictures.page_picture(url)
        return found, get

    def test_the_page_must_allow_large_previews(self):
        image = 'https://www.hindustantimes.com/ht-img/img/2026/12/18/1600x900/logo/film.jpg'
        self.assertEqual(self.read(page(image))[0], 'https://www.hindustantimes.com/ht-img/img/2026/12/18/400x225/film.jpg')
        for robots in ('index, follow', 'max-image-preview:standard', 'max-image-preview:none', ''):
            self.assertIsNone(self.read(page(image, robots))[0], robots)
        self.assertIsNone(self.read(page('http://plain.example/a.jpg'))[0])
        self.assertIsNone(self.read(page(image, status=403))[0])

    def test_other_hosts_are_never_asked(self):
        for url in ('https://news.google.com/rss/articles/1', 'https://www.keralatv.in.example/x', 'http://www.keralatv.in/x', None):
            found, get = self.read(page(PICTURE), url)
            self.assertIsNone(found)
            get.assert_not_called()

    def test_a_smaller_copy_is_used_when_it_exists(self):
        size = '<meta property="og:image:width" content="1672"><meta property="og:image:height" content="941">'
        for status, expected in ((200, PICTURE.replace('.jpg', '-550x310.jpg')), (404, PICTURE)):
            with patch.object(pictures.requests, 'head', return_value=SimpleNamespace(status_code=status)):
                self.assertEqual(self.read(page(PICTURE, extra=size), KTV)[0], expected)

    def test_search_results_find_their_article_in_the_publishers_feed(self):
        found_through_search = story('a', 'Kerala TV', 'https://news.google.com/rss/articles/1')
        unknown = story('b', 'Kerala TV', 'https://news.google.com/rss/articles/2')
        other = story('c', 'Another Paper', 'https://news.google.com/rss/articles/3')
        direct = story('d', 'Hindustan Times Tamil', HT)
        feed = SimpleNamespace(entries=[dict(title='Film a - OTT release', link=KTV, published_parsed=gmtime(NOW / 1000 - 3 * 86400))])
        with patch.object(pictures, 'page_picture', side_effect=lambda url: url + 'picture.jpg') as asked:
            result = pictures.add_release_pictures([[found_through_search, unknown], [other, direct]], lambda url: feed)
        self.assertEqual(result, {'a': KTV + 'picture.jpg', 'd': HT + 'picture.jpg'})
        self.assertEqual(found_through_search['imageUrl'], KTV + 'picture.jpg')
        self.assertNotIn('imageUrl', unknown)
        self.assertNotIn('imageUrl', other)
        self.assertEqual(asked.call_count, 2)

    def test_a_known_picture_is_kept_and_not_asked_for_again(self):
        old, repeated = story('a', 'Hindustan Times Tamil', HT, imageUrl='https://x.example/a.jpg'), story('a', 'Hindustan Times Tamil', HT)
        poster = story('p', 'TMDB', 'https://www.themoviedb.org/movie/1', posterUrl='https://image.tmdb.org/t/p/w300/p.jpg')
        with patch.object(pictures, 'page_picture') as asked:
            pictures.add_release_pictures([[repeated, poster], [old]], lambda url: self.fail('No feed is needed'))
        asked.assert_not_called()
        self.assertEqual(repeated['imageUrl'], 'https://x.example/a.jpg')

    def test_a_refusal_stops_the_requests_and_never_the_collection(self):
        rows = [story(str(n), 'Hindustan Times Tamil', f'{HT}?{n}') for n in range(5)]
        with patch.object(pictures.requests, 'get', return_value=Response(page(PICTURE, status=429))) as get:
            self.assertEqual(pictures.add_release_pictures([rows], None), {})
        self.assertEqual(get.call_count, 1)

        def broken(url):
            raise RuntimeError('feed is down')
        self.assertEqual(pictures.add_release_pictures([[story('k', 'Kerala TV', 'https://news.google.com/rss/1')]], broken), {})


if __name__ == '__main__':
    unittest.main()
