<?php
/**
 * Plugin Name: Global PR House Content Ledger
 * Description: Date-based active and archive views plus a daily publishing dashboard for German Chronicles.
 * Version: 1.0.0
 * Author: Global PR House
 * License: GPL-2.0-or-later
 */

if (!defined('ABSPATH')) {
    exit;
}

final class GPRH_Content_Ledger {
    const DAILY_TARGET = 10;

    public static function boot() {
        add_action('admin_menu', array(__CLASS__, 'add_admin_menu'));
        add_shortcode('gprh_active_content', array(__CLASS__, 'active_shortcode'));
        add_shortcode('gprh_content_archive', array(__CLASS__, 'archive_shortcode'));
        register_activation_hook(__FILE__, array(__CLASS__, 'activate'));
    }

    public static function activate() {
        self::ensure_page('Active Content', 'active-content', '[gprh_active_content]');
        self::ensure_page('Content Archive', 'content-archive', '[gprh_content_archive]');
    }

    private static function ensure_page($title, $slug, $content) {
        $page = get_page_by_path($slug, OBJECT, 'page');
        if ($page) {
            return;
        }

        wp_insert_post(array(
            'post_type' => 'page',
            'post_status' => 'publish',
            'post_title' => $title,
            'post_name' => $slug,
            'post_content' => $content,
            'comment_status' => 'closed',
        ));
    }

    private static function bounds() {
        $now = current_datetime();
        return array(
            'now' => $now,
            'active_after' => $now->modify('-30 days')->format('Y-m-d H:i:s'),
            'archive_before' => $now->modify('-1 year')->format('Y-m-d H:i:s'),
            'today_start' => $now->setTime(0, 0, 0)->format('Y-m-d H:i:s'),
            'tomorrow_start' => $now->setTime(0, 0, 0)->modify('+1 day')->format('Y-m-d H:i:s'),
        );
    }

    private static function count_posts($after = null, $before = null) {
        $date_query = array();
        if ($after) {
            $date_query['after'] = $after;
            $date_query['inclusive'] = true;
        }
        if ($before) {
            $date_query['before'] = $before;
            $date_query['inclusive'] = false;
        }

        $query = new WP_Query(array(
            'post_type' => 'post',
            'post_status' => 'publish',
            'posts_per_page' => 1,
            'fields' => 'ids',
            'date_query' => $date_query,
            'no_found_rows' => false,
            'ignore_sticky_posts' => true,
        ));
        return (int) $query->found_posts;
    }

    public static function add_admin_menu() {
        add_menu_page(
            'Global PR House Content Ledger',
            'Content Ledger',
            'edit_posts',
            'gprh-content-ledger',
            array(__CLASS__, 'render_admin_page'),
            'dashicons-chart-bar',
            26
        );
    }

    public static function render_admin_page() {
        if (!current_user_can('edit_posts')) {
            return;
        }
        $bounds = self::bounds();
        $today = self::count_posts($bounds['today_start'], $bounds['tomorrow_start']);
        $month_start = $bounds['now']->modify('first day of this month')->setTime(0, 0, 0)->format('Y-m-d H:i:s');
        $month = self::count_posts($month_start, $bounds['tomorrow_start']);
        $active = self::count_posts($bounds['active_after'], null);
        $archive = self::count_posts(null, $bounds['archive_before']);
        $total = wp_count_posts('post')->publish;
        $active_page = get_page_by_path('active-content', OBJECT, 'page');
        $archive_page = get_page_by_path('content-archive', OBJECT, 'page');
        ?>
        <div class="wrap">
            <h1>Global PR House — Content Ledger</h1>
            <p>German Chronicles publishing overview. Active content is from the last 30 days. Older than one year appears in the archive view; published posts remain available.</p>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;max-width:980px;margin:22px 0">
                <?php self::metric('Published today', $today, 'Daily target: ' . self::DAILY_TARGET . '–15'); ?>
                <?php self::metric('Published this month', $month, 'Current calendar month'); ?>
                <?php self::metric('Active · last 30 days', $active, 'Shown on the Active Content page'); ?>
                <?php self::metric('Archive · over one year', $archive, 'Still published and accessible'); ?>
                <?php self::metric('Published total', $total, 'All published posts'); ?>
            </div>
            <p><a class="button button-primary" href="<?php echo esc_url(admin_url('post-new.php')); ?>">Write a manual post</a>
            <?php if ($active_page) : ?> <a class="button" href="<?php echo esc_url(get_permalink($active_page)); ?>">View Active Content</a><?php endif; ?>
            <?php if ($archive_page) : ?> <a class="button" href="<?php echo esc_url(get_permalink($archive_page)); ?>">View Content Archive</a><?php endif; ?></p>
            <p style="max-width:980px;color:#646970">The daily target is a progress indicator only. This plugin does not create posts or publish automatically.</p>
        </div>
        <style>.gprh-metric{background:#fff;border:1px solid #dcdcde;border-radius:8px;padding:16px}.gprh-metric strong{display:block;font-size:26px;margin:8px 0}.gprh-metric span{color:#646970}</style>
        <?php
    }

    private static function metric($label, $value, $note) {
        echo '<div class="gprh-metric"><span>' . esc_html($label) . '</span><strong>' . esc_html(number_format_i18n((int) $value)) . '</strong><span>' . esc_html($note) . '</span></div>';
    }

    public static function active_shortcode() {
        $bounds = self::bounds();
        return self::render_post_list(array(
            'date_query' => array(array('after' => $bounds['active_after'], 'inclusive' => true)),
            'posts_per_page' => 30,
        ), 'No posts in the last 30 days yet.');
    }

    public static function archive_shortcode() {
        $bounds = self::bounds();
        return self::render_post_list(array(
            'date_query' => array(array('before' => $bounds['archive_before'], 'inclusive' => false)),
            'posts_per_page' => 30,
            'paged' => max(1, get_query_var('paged'), get_query_var('page')),
        ), 'No posts older than one year yet.');
    }

    private static function render_post_list($args, $empty_message) {
        $query = new WP_Query(array_merge(array(
            'post_type' => 'post',
            'post_status' => 'publish',
            'ignore_sticky_posts' => true,
        ), $args));
        if (!$query->have_posts()) {
            return '<p>' . esc_html($empty_message) . '</p>';
        }

        ob_start();
        echo '<div class="gprh-content-list">';
        while ($query->have_posts()) {
            $query->the_post();
            echo '<article class="gprh-content-item"><h2><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a></h2>';
            echo '<p class="gprh-content-meta">' . esc_html(get_the_date()) . '</p>';
            echo '<p>' . esc_html(wp_trim_words(get_the_excerpt(), 32)) . '</p></article>';
        }
        echo '</div>';
        if ($query->max_num_pages > 1) {
            echo '<nav class="gprh-content-pagination" aria-label="Content pages">';
            echo wp_kses_post(paginate_links(array(
                'total' => (int) $query->max_num_pages,
                'current' => max(1, get_query_var('paged'), get_query_var('page')),
                'type' => 'list',
            )));
            echo '</nav>';
        }
        echo '<style>.gprh-content-item{padding:16px 0;border-bottom:1px solid #e5e7eb}.gprh-content-item h2{font-size:1.25em;margin:0 0 6px}.gprh-content-item h2 a{text-decoration:none}.gprh-content-meta{font-size:.9em;opacity:.72;margin:0 0 8px}</style>';
        wp_reset_postdata();
        return ob_get_clean();
    }
}

GPRH_Content_Ledger::boot();
