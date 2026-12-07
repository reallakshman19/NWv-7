import unittest
from story_media import feed_media, safe_image, Metadata, uncropped_publisher_image, inspect_image_response, probe_allowed, resolve_section_media
from unittest.mock import patch
class MediaTests(unittest.TestCase):
    def test_media_and_signed_urls(self):
        self.assertEqual(feed_media({'media_content':[{'url':'https://example.com/a.jpg?sig=ABC','type':'image/jpeg'}]}, 'https://example.com/story'), 'https://example.com/a.jpg?sig=ABC')
    def test_ignore_audio_and_unsafe_urls(self):
        self.assertEqual(feed_media({'enclosures':[{'href':'https://example.com/x.mp3','type':'audio/mpeg'}]}, 'https://example.com/story'), '')
        self.assertEqual(safe_image('javascript:alert(1)'), '')
        self.assertEqual(safe_image(None,'https://example.com/story'), '')
        self.assertEqual(safe_image('https://example.com/favicon.ico'), '')
    def test_same_asset_rendition(self):
        raw = 'https://c.ndtvimg.com/2026-12/story.jpg'
        crop = raw + '?im=FeatureCrop,algorithm=dnn,width=1280,height=720'
        self.assertEqual(uncropped_publisher_image(crop), raw)
        self.assertEqual(uncropped_publisher_image(crop + '&sig=abc'), '')
        self.assertEqual(uncropped_publisher_image(crop.replace('c.ndtvimg.com','example.com')), '')
    def test_publisher_metadata(self):
        p=Metadata()
        p.feed('<meta property="og:image" content="https://example.com/photo.jpg"><meta name="description" content="Publisher excerpt">')
        self.assertEqual(p.images,['https://example.com/photo.jpg'])
        self.assertEqual(p.descriptions['description'],'Publisher excerpt')
    def test_response_inspection(self):
        self.assertEqual(inspect_image_response(200,'text/html',b'<html>error'), 'non_image')
        self.assertEqual(inspect_image_response(200,'image/jpeg',b'\xff\xd8\xff'), 'image_response')
        self.assertEqual(inspect_image_response(206,'image/jpeg',b'\xff\xd8\xff'), 'unconfirmed')
        self.assertEqual(inspect_image_response(403,'text/html',b''), 'restricted')
        self.assertEqual(inspect_image_response(200,'application/octet-stream',b'\xff\xd8\xff'), 'unconfirmed')
        self.assertFalse(probe_allowed('https://c.ndtvimg.com.evil.example/a.jpg'))
        self.assertFalse(probe_allowed('https://c.ndtvimg.com:8443/a.jpg'))
    def test_reorders_observed_good_without_dropping_article(self):
        bad='https://c.ndtvimg.com/a.jpg'
        good='https://c.ndtvimg.com/b.jpg'
        row={'url':'https://ndtv.com/story','title':'Report','imageUrl':bad,'imageAlternatives':[good]}
        with patch('story_media.inspect_image', side_effect=lambda url,now: {'state':'non_image' if url==bad else 'image_response','checkedAt':now,'method':'stream-get-v2'}), patch('story_media.enrich_sections'):
            resolve_section_media({'world':[row]},budget=6,now_ms=1000)
        self.assertEqual(row['imageUrl'],good)
        self.assertEqual(row['imageAlternatives'],[bad])
        self.assertEqual(row['title'],'Report')
        previous={'sections':{'world':[dict(row)]}}
        with patch('story_media.inspect_image') as inspect, patch('story_media.enrich_sections'):
            resolve_section_media({'world':[row]},previous,budget=6,now_ms=2000)
            inspect.assert_not_called()
if __name__=='__main__': unittest.main()
