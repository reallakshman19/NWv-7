import unittest
from story_media import feed_media, safe_image, Metadata
class MediaTests(unittest.TestCase):
    def test_media_and_signed_urls(self):
        self.assertEqual(feed_media({'media_content':[{'url':'https://example.com/a.jpg?sig=ABC','type':'image/jpeg'}]}, 'https://example.com/story'), 'https://example.com/a.jpg?sig=ABC')
    def test_ignore_audio_and_unsafe_urls(self):
        self.assertEqual(feed_media({'enclosures':[{'href':'https://example.com/x.mp3','type':'audio/mpeg'}]}, 'https://example.com/story'), '')
        self.assertEqual(safe_image('javascript:alert(1)'), '')
        self.assertEqual(safe_image(None,'https://example.com/story'), '')
        self.assertEqual(safe_image('https://example.com/favicon.ico'), '')
    def test_publisher_metadata(self):
        p=Metadata()
        p.feed('<meta property="og:image" content="https://example.com/photo.jpg"><meta name="description" content="Publisher excerpt">')
        self.assertEqual(p.images,['https://example.com/photo.jpg'])
        self.assertEqual(p.descriptions['description'],'Publisher excerpt')
if __name__=='__main__': unittest.main()
