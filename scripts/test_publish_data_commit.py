"""Real bare Git remote, real shallow clones, no mocked Git commands."""
import concurrent.futures
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

PUBLISH = Path(__file__).with_name('publish_data_commit.sh').resolve()


def git(cwd, *args):
    return subprocess.check_output(['git', '-C', str(cwd), *args], stderr=subprocess.STDOUT, text=True).strip()


class PublicationTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.remote = self.root / 'remote.git'
        git(self.root, 'init', '--bare', '--initial-branch=main', str(self.remote))
        self.seed = self.root / 'seed'
        git(self.root, 'clone', self.remote.as_uri(), str(self.seed))
        self.identity(self.seed)
        for name in ['a.json', 'a-report.json', 'delete.json', 'unrelated.json']:
            (self.seed / name).write_text('old\n')
        git(self.seed, 'add', '.')
        git(self.seed, 'commit', '-m', 'initial')
        git(self.seed, 'push', 'origin', 'main')

    def tearDown(self):
        self.tmp.cleanup()

    def identity(self, path):
        git(path, 'config', 'user.name', 'Git transaction test')
        git(path, 'config', 'user.email', 'test@example.invalid')

    def writer(self, name, changes):
        p = self.root / name
        git(self.root, 'clone', '--depth=1', self.remote.as_uri(), str(p))
        self.identity(p)
        for f, value in changes.items():
            if value is None:
                (p / f).unlink()
            else:
                (p / f).write_text(value)
        git(p, 'add', '-A')
        git(p, 'commit', '-m', name, '-m', 'Sections-Recovery-Run: 123')
        return p

    def publish(self, p, *paths, attempts='32', remote=None):
        if remote is not None:
            git(p, 'remote', 'set-url', 'origin', remote)
        return subprocess.run(['bash', str(PUBLISH), *paths], cwd=p, text=True,
                              capture_output=True, env={**os.environ, 'DATA_PUBLISH_ATTEMPTS': attempts,
                              'DATA_PUBLISH_RETRY_SECONDS': '0.05'})

    def test_unfit_file_keeps_the_last_good_data(self):
        for area in ['public/data', 'public/newsdata']:
            (self.seed / area).mkdir(parents=True)
            (self.seed / area / 'news.json').write_text('{"good": 1}\n')
        git(self.seed, 'add', '.')
        git(self.seed, 'commit', '-m', 'data')
        git(self.seed, 'push', 'origin', 'main')
        before = git(self.remote, 'rev-parse', 'main')
        cases = {'broken': ('public/data/news.json', '{"cut'), 'finance': ('public/data/stocks-today.json', '{}'),
                 'secret': ('public/newsdata/news.json', '{"k": "' + 'ghp_' + 'a' * 36 + '"}')}
        for name, (path, text) in cases.items():
            result = self.publish(self.writer(name, {path: text}), path)
            self.assertEqual(result.returncode, 3, result.stderr)
            self.assertIn('Not published', result.stderr)
            self.assertNotIn('ghp_', result.stdout + result.stderr)
        self.assertEqual(git(self.remote, 'rev-parse', 'main'), before)
        # The seed also lacks files that the site audit wants; that is not this commit's fault.
        good = self.publish(self.writer('good', {'public/data/news.json': '{"good": 2}\n'}), 'public/data/news.json')
        self.assertEqual(good.returncode, 0, good.stderr)

    def value(self, name):
        return git(self.remote, 'show', 'main:' + name)

    def test_c1_twelve_concurrent_shallow_writers(self):
        writers = [self.writer(f'writer{i}', {f'feed{i}.json': str(i)}) for i in range(12)]
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            results = list(pool.map(lambda pair: self.publish(pair[1], f'feed{pair[0]}.json'), enumerate(writers)))
        self.assertTrue(all(r.returncode == 0 for r in results), [(r.returncode, r.stderr) for r in results])
        for i in range(12):
            self.assertEqual(self.value(f'feed{i}.json'), str(i))
        self.assertEqual(git(self.remote, 'rev-list', '--count', 'main'), '13')

    def test_c2_overlap_in_unchanged_companion_preserves_newer_group(self):
        late = self.writer('late', {'a.json': 'older'})
        new = self.writer('new', {'a-report.json': 'new report'})
        self.assertEqual(self.publish(new, 'a.json', 'a-report.json').returncode, 0)
        result = self.publish(late, 'a.json', 'a-report.json')
        self.assertEqual(result.returncode, 75, result.stderr)
        self.assertIn('overlap_reacquire', result.stdout)
        self.assertEqual(self.value('a.json'), 'old')
        self.assertEqual(self.value('a-report.json'), 'new report')

    def test_c3_failed_transport_then_resume_and_idempotent_replay(self):
        p = self.writer('resume', {'a.json': 'fresh'})
        result = self.publish(p, 'a.json', attempts='2', remote=(self.root / 'missing.git').as_uri())
        self.assertEqual(result.returncode, 75)
        self.assertEqual(self.value('a.json'), 'old')
        self.assertEqual(self.publish(p, 'a.json', remote=self.remote.as_uri()).returncode, 0)
        result = self.publish(p, 'a.json')
        self.assertEqual(result.returncode, 0)
        self.assertIn('already_present', result.stdout)
        self.assertEqual(git(self.remote, 'rev-list', '--count', 'main'), '2')

    def test_g1_exact_atomic_group_deletion_and_provenance(self):
        p = self.writer('group', {'a.json': 'new', 'a-report.json': 'report', 'delete.json': None})
        other = self.writer('other', {'unrelated.json': 'independent'})
        self.assertEqual(self.publish(other, 'unrelated.json').returncode, 0)
        self.assertEqual(self.publish(p, 'a.json', 'a-report.json', 'delete.json').returncode, 0)
        self.assertEqual(self.value('a.json'), 'new')
        self.assertEqual(self.value('a-report.json'), 'report')
        self.assertEqual(self.value('unrelated.json'), 'independent')
        self.assertNotIn('delete.json', git(self.remote, 'ls-tree', '-r', '--name-only', 'main'))
        self.assertIn('Sections-Recovery-Run: 123', git(self.remote, 'log', '-1', '--format=%B', 'main'))
        self.assertEqual(git(p, 'status', '--porcelain'), '')

    def test_g2_invalid_scope_does_not_prevent_healthy_writer(self):
        bad = self.writer('bad', {'a.json': 'bad', 'unrelated.json': 'bad'})
        good = self.writer('good', {'a-report.json': 'healthy'})
        self.assertEqual(self.publish(bad, 'a.json').returncode, 2)
        self.assertEqual(self.publish(good, 'a-report.json').returncode, 0)
        self.assertEqual(self.value('a.json'), 'old')
        self.assertEqual(self.value('unrelated.json'), 'old')
        self.assertEqual(self.value('a-report.json'), 'healthy')


if __name__ == '__main__':
    unittest.main()
